import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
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
    const plan = planPathRules(pathPriors(threads, prior), config.graveThemes);

    const files = [];
    for (const file of plan.files) {
      const content = renderPathRuleFile(file, slug, context.language);
      const path = join(root, file.file);
      const state = stateOf(await readIfExists(path), content);
      if (values.write && (state === "new" || state === "updated")) {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, content, "utf8");
      }
      files.push({ file, content, state });
    }

    context.stdout(
      renderRulesOutput(
        { repo: slug, since: since.toISOString(), until: now.toISOString(), minLift: prior.minLift, minSupport: prior.minThemeThreads, files, skipped: plan.skipped, written: values.write },
        context.language,
      ),
    );
  },
};
