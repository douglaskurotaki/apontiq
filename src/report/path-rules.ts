import { GENERATED_RULES_MARKER, type PathRuleFile } from "../domain/path-rules.ts";
import { THEMES } from "../domain/taxonomy.ts";
import { formatDay, formatNumber } from "../i18n/format.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import { percent } from "./markdown.ts";

/** What `--write` does, or would do, to a file. */
export type PathRuleState = "new" | "updated" | "unchanged" | "kept";

const DESCRIPTIONS = new Map(THEMES.map((theme) => [theme.slug, theme.description]));

/**
 * The rules file of one path. Only Apontiq text goes in: the theme slug, its
 * taxonomy description, the path and the counts, never a review comment.
 */
export function renderPathRuleFile(file: PathRuleFile, repo: string, language: Language): string {
  const t = messagesFor(language).rules.file;
  const out = ["---", "paths:", `  - "${file.prefix}/**"`, "---", `${GENERATED_RULES_MARKER} · ${t.marker(repo)} -->`, "", t.heading(file.prefix), ""];
  for (const theme of file.themes) {
    out.push(t.rule(theme.theme, theme.severe, file.prefix, DESCRIPTIONS.get(theme.theme) ?? ""));
    // The counts change on every run, so they stay out of the bullet, in a line the scan does not read as a rule.
    const stats = t.stats(theme.threads, theme.prefixThreads, file.prefix, percent(theme.share, 1, language), formatNumber(theme.lift, language, 1));
    out.push(`  <!-- ${stats} -->`);
  }
  return `${out.join("\n")}\n`;
}

export interface RulesOutput {
  repo: string;
  since: string;
  until: string;
  minLift: number;
  minSupport: number;
  files: ReadonlyArray<{ file: PathRuleFile; content: string; state: PathRuleState }>;
  skipped: number;
  written: boolean;
}

/** What `apontiq rules` prints: the files it would write, or what `--write` did to each. */
export function renderRulesOutput(output: RulesOutput, language: Language): string {
  const t = messagesFor(language).rules;
  const since = formatDay(output.since, language);
  const until = formatDay(output.until, language);
  const out = [t.title(output.repo), ""];
  if (output.files.length === 0) {
    out.push(t.none(output.minLift, output.minSupport, since, until), "");
  } else {
    out.push(t.summary(output.files.length, output.minLift, output.minSupport, since, until), "");
  }
  if (output.skipped > 0) out.push(t.skipped(output.skipped), "");
  if (output.files.length === 0) return out.join("\n");

  if (output.written) {
    for (const { file, state } of output.files) out.push(`- \`${file.file}\`: ${t.state[state]}`);
    out.push("", t.written, "");
    return out.join("\n");
  }
  out.push(t.dryRun, "");
  for (const { file, content, state } of output.files) {
    out.push(`## \`${file.file}\` (${t.wouldBe[state]})`, "");
    if (state === "new" || state === "updated") out.push("```markdown", content.trimEnd(), "```", "");
  }
  return out.join("\n");
}
