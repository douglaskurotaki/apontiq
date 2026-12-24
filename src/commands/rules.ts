import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import { parseArgs } from "node:util";
import { isGeneratedRulesFile, planPathRules } from "../domain/path-rules.ts";
import { DEFAULT_PRIOR_OPTIONS, pathPriors } from "../domain/priors.ts";
import { parseSince } from "../domain/since.ts";
import { formatRepo } from "../github/repo.ts";
import { messagesFor } from "../i18n/language.ts";
import { renderPathRuleFile, renderRulesOutput, type PathRuleState } from "../report/path-rules.ts";
import { cloneRoot } from "../rules/load-team-rules.ts";
import { cacheDir, createCache } from "../store/cache.ts";
import { resolveConfig, resolveRepo, type Command } from "./command.ts";
import { historyThreads } from "./preflight.ts";

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Whether `file`, relative to `root`, stays in the clone once its symbolic links are followed. A checkout
 * can bring `.claude` or a generated file as a link to anywhere, and the command writes with the user's
 * permissions. A missing part is fine: `mkdir` creates it as a plain directory.
 */
async function staysInClone(root: string, file: string): Promise<boolean> {
  const realRoot = await realpath(root);
  const parts = file.split("/");
  let current = root;
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    let isLink: boolean;
    try {
      isLink = (await lstat(current)).isSymbolicLink();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
      throw error;
    }
    if (!isLink) continue;
    if (index === parts.length - 1) return false;
    let real: string;
    try {
      real = await realpath(current);
    } catch {
      return false;
    }
    if (real !== realRoot && !real.startsWith(`${realRoot}${sep}`)) return false;
  }
  return true;
}

/** A write cut short must not leave a file without its marker: the next run would take it for the team's and never repair it. */
async function writeWhole(path: string, content: string): Promise<void> {
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, content, { encoding: "utf8", flag: "wx" });
    await rename(tmp, path);
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
  }
}

function stateOf(existing: string | null, content: string): PathRuleState {
  if (existing === null) return "new";
  if (!isGeneratedRulesFile(existing.split("\n"))) return "kept";
  return existing === content ? "unchanged" : "updated";
}

/** Path rules from the scan cache: never the network or a model (like preflight), and files only with `--write`. */
export const rulesCommand: Command = {
  name: "rules",
  async run(args, context) {
    const { values } = parseArgs({
      args,
      options: {
        repo: { type: "string" },
        window: { type: "string" },
        write: { type: "boolean", default: false },
      },
    });

    const now = context.now();
    const config = await resolveConfig(context);
    const since = parseSince(values.window ?? config.preflight.window, now, "--window");
    const repo = await resolveRepo(values.repo, context);
    const slug = formatRepo(repo);
    const t = messagesFor(context.language).rules;

    const root = await cloneRoot(context.git, context.cwd, repo);
    if (!root) throw new Error(t.notInClone(slug));
    const cache = createCache(cacheDir(repo, context.env));
    const prs = await cache.loadPullRequests();
    if (prs === null) throw new Error(t.noScanCache(slug));

    const { threads } = historyThreads(since, prs, await cache.loadClassifications());
    const prior = { ...DEFAULT_PRIOR_OPTIONS, minLift: config.preflight.minLift, minThemeThreads: config.preflight.minSupport };
    const plan = planPathRules(pathPriors(threads, prior), config.check.severeThemes);

    // Every file is checked before the first write, so a refused one leaves the others as they were.
    const files = [];
    for (const file of plan.files) {
      if (!(await staysInClone(root, file.file))) throw new Error(t.outsideClone(file.file));
      const content = renderPathRuleFile(file, slug, context.language);
      files.push({ file, content, state: stateOf(await readIfExists(join(root, file.file)), content) });
    }
    if (values.write) {
      for (const { file, content, state } of files) {
        if (state !== "new" && state !== "updated") continue;
        const path = join(root, file.file);
        await mkdir(dirname(path), { recursive: true });
        await writeWhole(path, content);
      }
    }

    context.stdout(
      renderRulesOutput(
        { repo: slug, since: since.toISOString(), until: now.toISOString(), minLift: prior.minLift, minSupport: prior.minThemeThreads, files, skipped: plan.skipped, written: values.write },
        context.language,
      ),
    );
  },
};
