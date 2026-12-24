import { BOT_NOISE_MAX_ACCEPTED, BOT_NOISE_MIN_FINDINGS, type BotNoise } from "../domain/bot-noise.ts";
import { PEOPLE_ONLY_MIN } from "../domain/people-only.ts";
import { ROOT_PREFIX } from "../domain/priors.ts";
import { THEMES } from "../domain/taxonomy.ts";
import { CLOSURES } from "../domain/types.ts";
import type { Messages } from "../i18n/en.ts";
import { formatDay, formatNumber } from "../i18n/format.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import type { ClosureCounts, ScanReport } from "./aggregate.ts";
import { roundedPercent } from "./percent.ts";
import { renderPreflight } from "./preflight-markdown.ts";
import type { BotConfigSection } from "./bot-config.ts";
import { printable } from "./printable.ts";
import type { TeamRulesSection } from "./team-rules.ts";

const MAX_THEMES = 20;
const MAX_PRIORS = 25;
const MAX_PR_LINKS = 15;
const MAX_RULES = 20;
const MAX_RULE_CHARS = 140;

/** A path as a table cell: a `|` would split the row, in the markdown and in the HTML made from it. */
/** A path prefix as the report shows it, with the root in the reader's language. */
export function prefixText(prefix: string, language: Language): string {
  return prefix === ROOT_PREFIX ? messagesFor(language).report.rootPrefix : prefix;
}

function pathCell(path: string): string {
  return `\`${path.replaceAll("|", "\\|")}\``;
}

export function percent(part: number, total: number, language: Language): string {
  const value = roundedPercent(part, total);
  return value === null ? "—" : `${formatNumber(value, language, 1)}%`;
}

/** What every section needs to write in one language. */
interface Writer {
  language: Language;
  t: Messages["report"];
  /** Some thread has no verdict: Ignored splits into no reply and replied, no verdict. */
  splitIgnored: boolean;
}

/** The Ignored header, as one column or as no reply and replied, no verdict. */
function ignoredHeaders({ t, splitIgnored }: Writer): string[] {
  return splitIgnored ? [t.closure.noReply, t.closure.repliedWithoutVerdict] : [t.closureLabel.ignored];
}

/** The Ignored count, as one cell or as no reply and replied, no verdict. */
function ignoredCounts(counts: ClosureCounts, { splitIgnored }: Writer): number[] {
  return splitIgnored ? [counts.ignored - counts.repliedWithoutVerdict, counts.repliedWithoutVerdict] : [counts.ignored];
}

function closureRow(label: string, counts: ClosureCounts, writer: Writer): string {
  const shares = CLOSURES.flatMap((closure) => (closure === "ignored" ? ignoredCounts(counts, writer) : [counts[closure]]));
  const cells = shares.map((count) => percent(count, counts.total, writer.language));
  return `| ${label} | ${counts.total} | ${cells.join(" | ")} |`;
}

/** `[#7](url), [#8](url)`, cut at `MAX_PR_LINKS` with how many were left out. */
export function prLinks(prs: ReadonlyArray<{ number: number; url: string }>, t: Messages["report"]): string {
  const links = prs.slice(0, MAX_PR_LINKS).map((pr) => `[#${pr.number}](${pr.url})`).join(", ");
  return prs.length > MAX_PR_LINKS ? `${links}${t.andMore(prs.length - MAX_PR_LINKS)}` : links;
}

function scorecardLines(report: ScanReport, closureWriter: Writer): string[] {
  // The scorecard reads the people-only verdict, which an old cache entry lacks
  // even when the closure table has every verdict it reads.
  const splitIgnored = closureWriter.splitIgnored || report.reviewerScorecard.some((score) => score.closure.repliedWithoutVerdict > 0);
  const writer: Writer = { ...closureWriter, splitIgnored };
  const { t, language } = writer;
  const { scorecard, label, closureLabel } = t;
  const withThemes = report.classified > 0;
  const out = [`## ${scorecard.heading}`, ""];
  out.push(scorecard.intro, "");
  const legend = [scorecard.legend];
  if (splitIgnored) legend.push(scorecard.legendWithoutVerdict);
  if (withThemes) legend.push(scorecard.legendSevere, scorecard.legendRepetition);
  out.push(legend.join(" "), "");
  const headers = [
    label.reviewer,
    label.findings,
    label.prs,
    closureLabel.fixed,
    closureLabel.refused,
    scorecard.resolvedChangedLine,
    scorecard.resolvedUnchanged,
    closureLabel.changed_without_record,
    ...ignoredHeaders(writer),
    scorecard.changedCode,
  ];
  if (withThemes) headers.push(scorecard.severeTheme, scorecard.severeIgnored, scorecard.repeats, scorecard.unique);
  out.push(`| ${headers.join(" | ")} |`, `|${headers.map(() => "---").join("|")}|`);
  for (const score of report.reviewerScorecard) {
    const { closure, findings } = score;
    const shares = [
      closure.fixed,
      closure.refused,
      score.resolvedChangedLine,
      score.resolvedUnchanged,
      closure.changed_without_record,
      ...ignoredCounts(closure, writer),
      score.changedCode,
    ];
    const cells = [
      score.reviewer === null ? scorecard.groupLabel[score.kind] : `\`${score.reviewer}\``,
      String(findings),
      String(score.prs),
      ...shares.map((count) => percent(count, findings, language)),
    ];
    if (withThemes) {
      cells.push(
        percent(score.severe, score.classified, language),
        percent(score.severeIgnored, score.severe, language),
        percent(score.repeats, score.classified, language),
        percent(score.unique, score.classified, language),
      );
    }
    out.push(`| ${cells.join(" | ")} |`);
  }
  out.push("");
  if (!withThemes) out.push(`_${scorecard.classifierNote}_`, "");
  return out;
}

const DESCRIPTIONS = new Map(THEMES.map((theme) => [theme.slug, theme.description]));

const CODERABBIT = "coderabbitai[bot]";
const COPILOT = "copilot-pull-request-reviewer[bot]";

/** Where the instruction goes, as each bot reads it. Only Apontiq text goes in: no review comment. */
function botNoiseSnippet(entry: BotNoise, instruction: string, t: Messages["report"]["botNoise"]): string[] {
  if (entry.bot === CODERABBIT) {
    const file = `.coderabbit/instructions/${entry.name}.md`;
    return [t.coderabbit(file), "", "```markdown", "---", `id: ${entry.name}`, "paths:", `  - "${entry.glob}"`, "---", instruction, "```", ""];
  }
  if (entry.bot === COPILOT) {
    // The instruction is about review comments: the cloud agent writing code must not read it.
    const file = `.github/instructions/${entry.name}.instructions.md`;
    return [t.copilot(file), "", "```markdown", "---", `applyTo: "${entry.glob}"`, 'excludeAgent: "cloud-agent"', "---", instruction, "```", ""];
  }
  return [t.otherBot(entry.glob), "", "```text", instruction, "```", ""];
}

function byPrAuthorLines(report: ScanReport, { t: { byPrAuthor: t, scorecard }, language }: Writer): string[] {
  const { pullRequests, withoutAuthorKind, agentProducts, rows } = report.byPrAuthor;
  const out = [`## ${t.heading}`, ""];
  const known = pullRequests.person + pullRequests.agent + pullRequests.automation;
  if (known > 0) {
    const products = agentProducts.map((entry) => `${entry.product} ${entry.pullRequests}`).join(", ");
    out.push(t.intro, "", t.pullRequests(pullRequests.person, pullRequests.agent, products, pullRequests.automation), "");
  }
  if (withoutAuthorKind > 0) out.push(`_${t.withoutAuthorKind(withoutAuthorKind)}_`, "");
  if (known === 0) return out;
  if (pullRequests.agent === 0) return [...out, t.noAgents, ""];
  out.push(t.header, "|---|---|---|---|---|---|---|");
  for (const row of rows) {
    const cells = [
      row.reviewer === null ? scorecard.groupLabel[row.kind] : `\`${row.reviewer}\``,
      String(row.person.findings),
      percent(row.person.changedCode, row.person.findings, language),
      String(row.agent.findings),
      percent(row.agent.changedCode, row.agent.findings, language),
      row.sameProduct === null ? "—" : String(row.sameProduct.findings),
      row.sameProduct === null ? "—" : percent(row.sameProduct.changedCode, row.sameProduct.findings, language),
    ];
    out.push(`| ${cells.join(" | ")} |`);
  }
  out.push("");
  return out;
}

function botCostLines(report: ScanReport, { t: { botCosts: t }, language }: Writer): string[] {
  const { entries, configured, unmatched } = report.botCosts;
  if (entries.length === 0 && unmatched.length === 0) return [];
  const out = [`## ${t.heading}`, ""];
  if (entries.length === 0) return [...out, t.unmatched(unmatched.map((login) => `\`${login}\``).join(", ")), ""];
  const money = (value: number) => formatNumber(value, language, 2);
  out.push(t.intro, "", t.header, "|---|---|---|---|---|---|---|");
  for (const entry of entries) {
    const price = entry.price === null ? "—" : "perMonth" in entry.price ? t.perMonth(money(entry.price.perMonth)) : t.perPullRequest(money(entry.price.perPullRequest));
    const cost = entry.cost === null ? "—" : entry.months === null ? money(entry.cost) : t.monthlyCost(money(entry.cost), formatNumber(entry.months, language, 1));
    const cells = [
      `\`${entry.bot}\``,
      String(entry.prs),
      formatNumber(entry.findingsPerPr, language, 1),
      `${entry.changedCode} (${percent(entry.changedCode, entry.findings, language)})`,
      price,
      cost,
      entry.costPerChangedCode === null ? "—" : money(entry.costPerChangedCode),
    ];
    out.push(`| ${cells.join(" | ")} |`);
  }
  out.push("");
  if (!configured) out.push(t.noPrice(entries[0]!.bot), "");
  if (unmatched.length > 0) out.push(t.unmatched(unmatched.map((login) => `\`${login}\``).join(", ")), "");
  return out;
}

function botNoiseLines(report: ScanReport, writer: Writer): string[] {
  if (!report.reviewerScorecard.some((score) => score.kind === "bot")) return [];
  const { language } = writer;
  const t = writer.t.botNoise;
  const out = [`## ${t.heading}`, ""];
  if (report.classified === 0) return [...out, t.needsThemes, ""];
  const maxAccepted = percent(BOT_NOISE_MAX_ACCEPTED, 1, language);
  const { entries, omitted } = report.botNoise;
  if (entries.length === 0) return [...out, t.none(BOT_NOISE_MIN_FINDINGS, maxAccepted), ""];
  out.push(t.intro(BOT_NOISE_MIN_FINDINGS, maxAccepted), "");
  const since = formatDay(report.since, language);
  const until = formatDay(report.until, language);
  for (const entry of entries) {
    out.push(`### ${t.entry(entry.bot, entry.theme, entry.prefix)}`, "", t.counts(entry.discarded, entry.findings, entry.accepted), "");
    const instruction = t.instruction(entry.glob, entry.theme, DESCRIPTIONS.get(entry.theme) ?? "", entry.discarded, entry.findings, since, until);
    out.push(...botNoiseSnippet(entry, instruction, t));
  }
  if (omitted > 0) out.push(t.omitted(omitted), "");
  return out;
}

function peopleOnlyLines(report: ScanReport, writer: Writer): string[] {
  if (report.closureByKind.peer.total === 0) return [];
  const t = writer.t.peopleOnly;
  const out = [`## ${t.heading}`, ""];
  if (report.classified === 0) return [...out, t.needsThemes, ""];
  const { entries, omitted } = report.peopleOnly;
  if (entries.length === 0) return [...out, t.none(PEOPLE_ONLY_MIN), ""];
  out.push(t.intro(PEOPLE_ONLY_MIN), "", t.header, "|---|---|---|---|---|");
  for (const entry of entries) {
    const share = percent(entry.peopleOnly, entry.peerChangedCode, writer.language);
    out.push(`| ${pathCell(`${entry.prefix}/`)} | ${entry.peerChangedCode} | ${entry.peopleOnly} (${share}) | ${entry.peopleOnlySevere} | ${entry.repeatedBot} |`);
  }
  out.push("");
  if (omitted > 0) out.push(t.omitted(omitted), "");
  return out;
}

function scanSections(report: ScanReport, writer: Writer): string[] {
  const { t, language } = writer;
  const { label } = t;
  const out: string[] = [];
  out.push(`# ${t.summary.title(report.repo)}`, "");
  out.push(t.summary.window(formatDay(report.since, language), formatDay(report.until, language)), "");
  out.push("| | |", "|---|---|");
  out.push(`| ${label.prs} | ${t.summary.prs(report.pullRequests, report.pullRequestsWithThreads)} |`);
  out.push(`| ${label.threads} | ${report.threads} |`);
  out.push(`| ${label.classified} | ${t.summary.classified(report.classified, report.classifiers)} |`, "");
  if (writer.splitIgnored) out.push(t.summary.withoutClassifier(report.withoutVerdict, report.threads), "");
  if (report.truncatedPullRequests > 0) out.push(`_${t.summary.truncated(report.truncatedPullRequests)}_`, "");

  out.push(`## ${t.closure.heading}`, "");
  out.push(writer.splitIgnored ? t.closure.introWithoutVerdict : t.closure.intro, "");
  const headers = CLOSURES.flatMap((closure) => (closure === "ignored" ? ignoredHeaders(writer) : [t.closureLabel[closure]]));
  out.push(`| ${label.reviewer} | ${label.threads} | ${headers.join(" | ")} |`);
  out.push(`|---|---|${headers.map(() => "---").join("|")}|`);
  for (const kind of ["bot", "peer", "self"] as const) {
    if (report.closureByKind[kind].total > 0) out.push(closureRow(t.kindLabel[kind], report.closureByKind[kind], writer));
  }
  out.push(closureRow(`**${label.total}**`, report.closure, writer), "");

  if (report.threads === 0) {
    out.push(`_${t.closure.noThreads}_`, "");
    return out;
  }

  const { severeIgnored } = report;
  if (severeIgnored.severeThreads > 0) {
    const summary = t.severeIgnored.summary(severeIgnored.threads, severeIgnored.severeThreads, percent(severeIgnored.threads, severeIgnored.severeThreads, language));
    out.push(summary + (severeIgnored.prs.length > 0 ? t.severeIgnored.inPrs(severeIgnored.prs.length, prLinks(severeIgnored.prs, t)) : "."), "");
  }

  out.push(...scorecardLines(report, writer));
  out.push(...byPrAuthorLines(report, writer));
  out.push(...botCostLines(report, writer));
  out.push(...botNoiseLines(report, writer));
  out.push(...peopleOnlyLines(report, writer));

  if (report.classified === 0) {
    out.push(`_${t.themes.noClassification}_`, "");
    return out;
  }

  out.push(`## ${t.themes.heading}`, "");
  out.push(`| ${label.theme} | ${label.threads} | % | ${label.ignoredThreads} | ${label.prs} |`, "|---|---|---|---|---|");
  for (const theme of report.themes.slice(0, MAX_THEMES)) {
    const name = theme.severe ? t.themes.severe(theme.theme) : theme.theme;
    out.push(`| ${name} | ${theme.threads} | ${percent(theme.share, 1, language)} | ${theme.ignored} | ${theme.prs} |`);
  }
  out.push("");
  if (report.newLabels.length > 0) {
    out.push(t.themes.newLabels(report.newLabels.slice(0, 15).map((entry) => `\`${entry.label}\` (${entry.threads})`).join(", ")), "");
  }

  out.push(`## ${t.priors.heading}`, "");
  if (report.pathPriors.length === 0) {
    out.push(`_${t.priors.none}_`, "");
    return out;
  }
  out.push(t.priors.intro, "");
  out.push(`| ${label.path} | ${label.pathThreads} | ${label.theme} | ${label.pathShare} | ${label.lift} |`, "|---|---|---|---|---|");
  for (const prior of report.pathPriors.slice(0, MAX_PRIORS)) {
    const lift = formatNumber(prior.lift, language, 1);
    out.push(`| ${pathCell(prefixText(prior.prefix, language))} | ${prior.prefixThreads} | ${prior.theme} | ${percent(prior.share, 1, language)} | ${lift}× |`);
  }
  out.push("");
  return out;
}

function quoteRule(text: string): string {
  return text.length > MAX_RULE_CHARS ? `${text.slice(0, MAX_RULE_CHARS).trimEnd()}…` : text;
}

function teamRulesLines(section: TeamRulesSection, { t: { teamRules: t }, language }: Writer): string[] {
  const out = [`## ${t.heading}`, ""];
  if (!section.available) {
    const reason = section.reason === "no-local-clone" ? t.noLocalClone(section.repo) : t.historyUnreadable(section.root, section.error);
    out.push(`_${reason}_`, "");
    return out;
  }
  const { rules } = section;
  if (rules.length === 0) {
    out.push(`_${t.none}_`, "");
    return out;
  }

  const removed = rules.filter((rule) => rule.removedAt !== null).length;
  const measurable = rules.filter((rule) => rule.effect !== null);
  out.push(t.summary(rules.length, removed, measurable.length, section.unclassifiedInWindow), "");
  if (section.deletedFiles.length > 0) {
    for (const deleted of section.deletedFiles) out.push(`- ${t.deletedFile(deleted.file, formatDay(deleted.removedAt, language), deleted.rules)}`);
    out.push("");
  }
  out.push(t.method(section.windowDays, section.minThreads), "");

  const shown = measurable.filter((rule) => rule.effect!.enoughData);
  if (shown.length === 0) {
    out.push(`_${t.notEnoughData(section.minThreads)}_`, "");
    return out;
  }
  for (const rule of shown.slice(0, MAX_RULES)) {
    const { before, after, windowDays } = rule.effect!;
    const line = t.effect({
      text: quoteRule(rule.text),
      addedOn: formatDay(rule.addedAt, language),
      removedOn: rule.removedAt ? formatDay(rule.removedAt, language) : null,
      file: rule.file,
      sha: rule.sha,
      paths: rule.paths,
      theme: rule.theme!,
      windowDays,
      before: { share: percent(before.themeThreads, before.threads, language), themeThreads: before.themeThreads, threads: before.threads },
      after: { share: percent(after.themeThreads, after.threads, language), themeThreads: after.themeThreads, threads: after.threads },
    });
    out.push(`- ${line}`);
  }
  if (shown.length > MAX_RULES) out.push(`- ${t.more(shown.length - MAX_RULES)}`);
  out.push("");
  const left = measurable.length - shown.length;
  if (left > 0) out.push(`_${t.leftOut(left)}_`, "");
  return out;
}

const MAX_BOT_CONFIG_CHANGES = 20;

/** Text from the analyzed repository's files as inline code: a backtick would end it early. */
function inlineCode(text: string): string {
  return `\`${printable(text).replaceAll("`", "")}\``;
}

function botConfigLines(section: BotConfigSection, { t: { botConfig: t }, language }: Writer): string[] {
  const out = [`## ${t.heading}`, ""];
  if (!section.available) {
    const reason =
      section.reason === "no-local-clone"
        ? t.noLocalClone(section.repo)
        : section.reason === "shallow-clone"
          ? t.shallowClone(section.root)
          : t.historyUnreadable(section.root, section.error);
    return [...out, `_${reason}_`, ""];
  }
  if (section.changes.length === 0) return [...out, `_${t.none}_`, ""];
  out.push(t.method(section.windowDays, section.minFindings), "");
  for (const change of section.changes.slice(0, MAX_BOT_CONFIG_CHANGES)) {
    const { before, after, windowDays, enoughData } = change.effect;
    const head = t.entry(printable(change.file).replaceAll("`", ""), t.change[change.change], formatDay(change.at, language), change.sha, change.bot, change.globs.map(inlineCode).join(", "));
    const tail = enoughData
      ? t.effect(before.findings, percent(before.discarded, before.findings, language), after.findings, percent(after.discarded, after.findings, language), windowDays)
      : t.notEnoughData(before.findings, section.minFindings);
    out.push(`- ${head}${tail}`);
  }
  if (section.changes.length > MAX_BOT_CONFIG_CHANGES) out.push(`- ${t.more(section.changes.length - MAX_BOT_CONFIG_CHANGES)}`);
  out.push("");
  return out;
}

export function renderMarkdown(report: ScanReport, language: Language): string {
  const writer: Writer = { language, t: messagesFor(language).report, splitIgnored: report.withoutVerdict > 0 };
  const out = scanSections(report, writer);
  if (report.teamRules) out.push(...teamRulesLines(report.teamRules, writer));
  if (report.botConfig) out.push(...botConfigLines(report.botConfig, writer));
  out.push(renderPreflight(report.preflight, report, language));
  return out.join("\n");
}
