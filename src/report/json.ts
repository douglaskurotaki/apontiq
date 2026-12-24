import type { PreflightBrief } from "../domain/preflight.ts";
import { CLOSURES } from "../domain/types.ts";
import { THEME_DESCRIPTIONS_EN } from "../i18n/theme-descriptions.ts";
import type { AuthorGroupCounts, ClosureCounts, ScanReport } from "./aggregate.ts";
import { roundedPercent } from "./percent.ts";

/** Add fields; never rename or drop one within a version. The key sets are fixed in `test/json-contract.test.ts`. */
export const SCAN_SCHEMA_VERSION = 1;
export const PREFLIGHT_SCHEMA_VERSION = 1;

function closurePercentages(counts: ClosureCounts) {
  return {
    ...Object.fromEntries(CLOSURES.map((closure) => [closure, roundedPercent(counts[closure], counts.total)])),
    noReply: roundedPercent(counts.ignored - counts.repliedWithoutVerdict, counts.total),
    repliedWithoutVerdict: roundedPercent(counts.repliedWithoutVerdict, counts.total),
  };
}

function withPercent(group: AuthorGroupCounts) {
  return { ...group, percent: roundedPercent(group.changedCode, group.findings) };
}

/** Keep exact counts and shares; add the numeric equivalents of Markdown percentages. */
export function renderScanJson(report: ScanReport): string {
  const { severeIgnored, preflight, teamRules, botConfig } = report;
  return `${JSON.stringify({
    schemaVersion: SCAN_SCHEMA_VERSION,
    ...report,
    closurePercentages: closurePercentages(report.closure),
    closureByKindPercentages: {
      bot: closurePercentages(report.closureByKind.bot),
      peer: closurePercentages(report.closureByKind.peer),
      self: closurePercentages(report.closureByKind.self),
    },
    reviewerScorecard: report.reviewerScorecard.map((score) => ({
      ...score,
      percentages: {
        fixed: roundedPercent(score.closure.fixed, score.findings),
        refused: roundedPercent(score.closure.refused, score.findings),
        resolvedChangedLine: roundedPercent(score.resolvedChangedLine, score.findings),
        resolvedUnchanged: roundedPercent(score.resolvedUnchanged, score.findings),
        changed_without_record: roundedPercent(score.closure.changed_without_record, score.findings),
        ignored: roundedPercent(score.closure.ignored, score.findings),
        noReply: roundedPercent(score.closure.ignored - score.closure.repliedWithoutVerdict, score.findings),
        repliedWithoutVerdict: roundedPercent(score.closure.repliedWithoutVerdict, score.findings),
        changedCode: roundedPercent(score.changedCode, score.findings),
        severe: roundedPercent(score.severe, score.classified),
        severeIgnored: roundedPercent(score.severeIgnored, score.severe),
        repeats: roundedPercent(score.repeats, score.classified),
        unique: roundedPercent(score.unique, score.classified),
      },
    })),
    byPrAuthor: {
      ...report.byPrAuthor,
      rows: report.byPrAuthor.rows.map((row) => ({
        ...row,
        person: withPercent(row.person),
        agent: withPercent(row.agent),
        sameProduct: row.sameProduct && withPercent(row.sameProduct),
      })),
    },
    botCosts: {
      ...report.botCosts,
      entries: report.botCosts.entries.map((entry) => ({ ...entry, changedCodePercent: roundedPercent(entry.changedCode, entry.findings) })),
    },
    peopleOnly: {
      ...report.peopleOnly,
      entries: report.peopleOnly.entries.map((entry) => ({ ...entry, percent: roundedPercent(entry.peopleOnly, entry.peerChangedCode) })),
    },
    severeIgnored: { ...severeIgnored, percent: roundedPercent(severeIgnored.threads, severeIgnored.severeThreads) },
    themes: report.themes.map((theme) => ({ ...theme, percent: roundedPercent(theme.share, 1) })),
    pathPriors: report.pathPriors.map((prior) => ({ ...prior, percent: roundedPercent(prior.share, 1) })),
    preflight: {
      ...preflight,
      percent: roundedPercent(preflight.hits, preflight.predicted),
      themes: preflight.themes.map((theme) => ({
        ...theme,
        withPreflight: { ...theme.withPreflight, percent: roundedPercent(theme.withPreflight.appeared, theme.withPreflight.prs) },
        baseline: { ...theme.baseline, percent: roundedPercent(theme.baseline.appeared, theme.baseline.prs) },
      })),
    },
    ...(teamRules?.available && { teamRules: {
      ...teamRules,
      rules: teamRules.rules.map(({ generatedTheme, ...rule }) => {
        if (!rule.effect) return rule;
        const { before, after } = rule.effect;
        return {
          ...rule,
          effect: {
            ...rule.effect,
            before: { ...before, percent: roundedPercent(before.themeThreads, before.threads) },
            after: { ...after, percent: roundedPercent(after.themeThreads, after.threads) },
          },
        };
      }),
    } }),
    ...(botConfig?.available && { botConfig: {
      ...botConfig,
      changes: botConfig.changes.map((change) => {
        const { before, after } = change.effect;
        return {
          ...change,
          effect: {
            ...change.effect,
            before: { ...before, percent: roundedPercent(before.discarded, before.findings) },
            after: { ...after, percent: roundedPercent(after.discarded, after.findings) },
          },
        };
      }),
    } }),
  }, null, 2)}\n`;
}

/** The brief keeps the taxonomy's description for the pt-BR text; the JSON speaks English in every language (ADR-0020). */
export function renderPreflightJson(brief: PreflightBrief): string {
  const predictions = brief.predictions.map((item) => ({ ...item, description: THEME_DESCRIPTIONS_EN[item.theme] ?? item.description }));
  return `${JSON.stringify({ schemaVersion: PREFLIGHT_SCHEMA_VERSION, ...brief, predictions }, null, 2)}\n`;
}
