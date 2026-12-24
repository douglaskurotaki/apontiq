import { BOT_NOISE_MIN_FINDINGS } from "./bot-noise.ts";
import { matchesAnyGlob } from "./glob.ts";
import { EFFECT_WINDOW_DAYS, frontMatterList, parseLog, type NewLine } from "./team-rules.ts";

export const CODERABBIT_BOT = "coderabbitai[bot]";
export const COPILOT_REVIEW_BOT = "copilot-pull-request-reviewer[bot]";

/**
 * The review instructions each bot reads from the repository, as `apontiq scan` suggests them
 * in the bot noise section: the folder, the file suffix and the front matter key of the globs.
 */
const FORMATS: ReadonlyArray<{ prefix: string; suffix: string; bot: string; globsKey: string; commaList: boolean }> = [
  { prefix: ".coderabbit/instructions/", suffix: ".md", bot: CODERABBIT_BOT, globsKey: "paths", commaList: false },
  // `applyTo: "src/**,lib/**"` is one quoted string holding a comma-separated list.
  { prefix: ".github/instructions/", suffix: ".instructions.md", bot: COPILOT_REVIEW_BOT, globsKey: "applyTo", commaList: true },
];

/** Splits on the commas outside `{…}`, so `src/*.{ts,tsx}` stays one glob. */
function splitCommas(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of text) {
    if (char === "{") depth += 1;
    else if (char === "}") depth = Math.max(0, depth - 1);
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter((part) => part !== "");
}

export const BOT_CONFIG_PATHSPECS: readonly string[] = [":(glob).coderabbit/instructions/**/*.md", ":(glob).github/instructions/**/*.instructions.md"];

/**
 * `git log` arguments whose output `extractBotConfigChanges` parses, run at the repository root; the huge
 * context shows each whole file. Along the first parents, each diff starts from the state its parent had,
 * so the extractor's running state is that parent's, and a merge shows what it brought, dated when it landed.
 */
export const BOT_CONFIG_LOG_ARGS: readonly string[] = [
  "-c",
  "core.quotePath=false",
  "log",
  "-p",
  "--first-parent",
  "--diff-merges=first-parent",
  "--reverse",
  "--no-color",
  "--no-ext-diff",
  "--no-renames",
  "--src-prefix=a/",
  "--dst-prefix=b/",
  "--unified=100000",
  "--format=commit %H %cI",
  "--",
  ...BOT_CONFIG_PATHSPECS,
];

/** What a commit did to an instruction file, as far as the bot's review goes. Values of the `--json`. */
export type BotConfigChangeKind = "created" | "changed" | "removed";

export interface BotConfigChange {
  file: string;
  /** Login with `[bot]` of the bot that reads the file. */
  bot: string;
  /** Short SHA of the commit. */
  sha: string;
  at: string;
  change: BotConfigChangeKind;
  /** Where the effect is counted: the globs after a creation, before a removal, and both for a change. */
  globs: string[];
}

/**
 * The globs under which the bot reviews with this file, or null when the review does not read it:
 * a Copilot file without `applyTo` or with `excludeAgent: "code-review"`, or any file without globs.
 */
function reviewGlobs(lines: readonly NewLine[], format: (typeof FORMATS)[number]): string[] | null {
  if (format.bot === COPILOT_REVIEW_BOT && frontMatterList(lines, "excludeAgent").includes("code-review")) return null;
  const values = frontMatterList(lines, format.globsKey);
  const globs = format.commaList ? values.flatMap(splitCommas) : values;
  return globs.length > 0 ? globs : null;
}

/**
 * Each commit that started, changed or stopped a review instruction of CodeRabbit or Copilot, from
 * `git log` output made with `BOT_CONFIG_LOG_ARGS`. A file the review does not read is not a change
 * until it starts to apply; one that stops applying, by deletion or by an edit, counts as removed.
 */
export function extractBotConfigChanges(log: string): BotConfigChange[] {
  const changes: BotConfigChange[] = [];
  const applied = new Map<string, string[]>();
  for (const commit of parseLog(log)) {
    for (const file of commit.files) {
      const format = FORMATS.find((candidate) => file.file.startsWith(candidate.prefix) && file.file.endsWith(candidate.suffix));
      // A diff with no content (a mode change) leaves the instruction as it was.
      if (!format || (!file.deleted && file.lines.length === 0 && file.removed.length === 0)) continue;
      const before = applied.get(file.file) ?? null;
      const after = file.deleted ? null : reviewGlobs(file.lines, format);
      const entry = { file: file.file, bot: format.bot, sha: commit.sha, at: commit.date };
      if (before === null && after !== null) changes.push({ ...entry, change: "created", globs: after });
      else if (before !== null && after === null) changes.push({ ...entry, change: "removed", globs: before });
      else if (before !== null && after !== null) changes.push({ ...entry, change: "changed", globs: [...new Set([...before, ...after])] });
      if (after === null) applied.delete(file.file);
      else applied.set(file.file, after);
    }
  }
  return changes;
}

/** A bot finding placed in time and by path: what the effect counts. */
export interface DatedBotFinding {
  /** Login with `[bot]`. */
  bot: string;
  path: string;
  /** When the opening comment was written. */
  at: string;
  /** The code did not change after it, as **Changed the code** counts it in the Placar. */
  discarded: boolean;
}

export interface BotWindow {
  findings: number;
  discarded: number;
}

export interface BotConfigEffect {
  /** Length of each window; both have the same length and stay inside the scan window. */
  windowDays: number;
  before: BotWindow;
  after: BotWindow;
  /**
   * The window before has at least the minimum of the bot's findings under the globs. The window
   * after has no minimum: a bot that stopped pointing out there is what a working change looks like.
   */
  enoughData: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The bot's findings under the change's globs in the days before it versus the same number of days
 * after, with how many the team discarded. Both windows shrink together to fit the scan window,
 * as in the measure of the Regras do time.
 */
export function botConfigEffect(
  change: Pick<BotConfigChange, "bot" | "at" | "globs">,
  findings: readonly DatedBotFinding[],
  window: { since: string; until: string; windowDays?: number; minFindings?: number },
): BotConfigEffect {
  const at = Date.parse(change.at);
  const room = Math.min(at - Date.parse(window.since), Date.parse(window.until) - at) / DAY_MS;
  const windowDays = Math.max(0, Math.floor(Math.min(window.windowDays ?? EFFECT_WINDOW_DAYS, room)));
  const span = windowDays * DAY_MS;
  const own = findings.filter((finding) => finding.bot === change.bot && matchesAnyGlob(finding.path, change.globs));
  const count = (from: number, to: number): BotWindow => {
    const inWindow = own.filter((finding) => Date.parse(finding.at) >= from && Date.parse(finding.at) < to);
    return { findings: inWindow.length, discarded: inWindow.filter((finding) => finding.discarded).length };
  };
  const before = count(at - span, at);
  const after = count(at, at + span);
  return { windowDays, before, after, enoughData: windowDays > 0 && before.findings >= (window.minFindings ?? BOT_NOISE_MIN_FINDINGS) };
}
