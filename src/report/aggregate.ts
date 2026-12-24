import { botCosts, type BotCostSection, type BotPrice } from "../domain/bot-cost.ts";
import { botNoise, type BotNoiseSection } from "../domain/bot-noise.ts";
import { prAuthor, reviewerProduct, type AgentProduct, type PrAuthor, type PrAuthorKind } from "../domain/pr-author.ts";
import { peopleOnly, type PeopleOnlySection } from "../domain/people-only.ts";
import { closureOf, hasBotAndPersonReplies, hasPersonReplies, reviewerKind, withoutBotReplies } from "../domain/closure.ts";
import { groupDuplicates, knownLine } from "../domain/finding.ts";
import { measurePreflight, type MeasuredRun, type PreflightMeasure } from "../domain/preflight-measure.ts";
import { pathPriors, type PathPrior } from "../domain/priors.ts";
import { isSevere } from "../domain/taxonomy.ts";
import { CLOSURES, type Classification, type Closure, type PullRequest, type ReviewerKind } from "../domain/types.ts";
import type { BotConfigSection } from "./bot-config.ts";
import type { TeamRulesSection } from "./team-rules.ts";

export { DEFAULT_PRIOR_OPTIONS, pathPrefix, pathPriors, type PathPrior, type PriorOptions } from "../domain/priors.ts";

export interface FindingRow {
  pr: number;
  prUrl: string;
  threadUrl: string;
  path: string;
  /** `knownLine` of the thread: with `theme` and `path`, what `groupDuplicates` compares. */
  line: number | null;
  /** When the opening comment was written. */
  openedAt: string;
  kind: ReviewerKind;
  /** Login of whoever opened the thread. */
  reviewer: string;
  outdated: boolean;
  closure: Closure;
  /** `closure` as only people's replies decide it: what the Placar dos revisores counts. */
  closureWithoutBotReplies: Closure;
  /** False while the thread has no classification, or only a stale one (`Classification.staleVerdict`). */
  hasVerdict: boolean;
  /** `closure` is `ignored`, but a person replied and the thread has no verdict to tell a fix from a refusal. */
  repliedWithoutVerdict: boolean;
  /** The same for `closureWithoutBotReplies`, which reads the verdict over people's replies. */
  repliedWithoutPeopleVerdict: boolean;
  /** null while the thread has no classification. */
  theme: string | null;
  newLabel: string | null;
  /** Who wrote the PR; null for a PR read before the scan kept it. */
  prAuthor: PrAuthor | null;
}

export function toRows(prs: readonly PullRequest[], classifications: ReadonlyMap<string, Classification>): FindingRow[] {
  const rows: FindingRow[] = [];
  for (const pr of prs) {
    const author = prAuthor(pr);
    for (const thread of pr.threads) {
      const opening = thread.comments[0];
      if (!opening) continue;
      const classification = classifications.get(thread.id);
      const current = classification?.staleVerdict ? undefined : classification;
      const verdict = current?.verdict;
      // Only where bots and people both replied can the two verdicts differ. A cache
      // entry from before `peopleVerdict` lacks it there, and the closure goes without a verdict.
      const peopleVerdict = hasBotAndPersonReplies(thread, pr.author) ? current?.peopleVerdict : verdict;
      const closure = closureOf(thread, pr, verdict);
      const closureWithoutBotReplies = closureOf(withoutBotReplies(thread, pr.author), pr, peopleVerdict);
      const personReplied = hasPersonReplies(thread, pr.author);
      rows.push({
        pr: pr.number,
        prUrl: pr.url,
        threadUrl: opening.url,
        path: thread.path,
        line: knownLine(thread),
        openedAt: opening.createdAt,
        kind: reviewerKind(opening, pr.author),
        reviewer: opening.author,
        outdated: thread.isOutdated,
        closure,
        closureWithoutBotReplies,
        hasVerdict: verdict !== undefined,
        repliedWithoutVerdict: closure === "ignored" && personReplied && verdict === undefined,
        repliedWithoutPeopleVerdict: closureWithoutBotReplies === "ignored" && personReplied && peopleVerdict === undefined,
        theme: classification?.theme ?? null,
        newLabel: classification?.newLabel ?? null,
        prAuthor: author,
      });
    }
  }
  return rows;
}

export type ClosureCounts = Record<Closure, number> & {
  total: number;
  /** Of `ignored`: a person replied, but the thread has no verdict to tell a fix from a refusal. */
  repliedWithoutVerdict: number;
};

export interface ThemeStat {
  theme: string;
  severe: boolean;
  threads: number;
  share: number;
  ignored: number;
  prs: number;
}

/** One row of the Placar dos revisores. */
export interface ReviewerScore {
  /** The bot's login; null for the people groups, which never carry a name. */
  reviewer: string | null;
  kind: ReviewerKind;
  findings: number;
  prs: number;
  /** Counted without bot replies (`FindingRow.closureWithoutBotReplies`). */
  closure: ClosureCounts;
  /** Of `closure.resolved_without_record`: the thread is also outdated. */
  resolvedChangedLine: number;
  /** Of `closure.resolved_without_record`: the line was left as it was. */
  resolvedUnchanged: number;
  /** `fixed` + `resolvedChangedLine` + `changed_without_record`. */
  changedCode: number;
  classified: number;
  severe: number;
  severeIgnored: number;
  /** Of `classified`: duplicates (`groupDuplicates`) of a finding that another reviewer opened earlier in the same PR. */
  repeats: number;
  /** Of `classified`: findings that no other reviewer pointed out in the same PR. */
  unique: number;
}

export interface AuthorGroupCounts {
  findings: number;
  /** PRs where the reviewer opened at least one of these findings. */
  prs: number;
  /** As **Changed the code** counts it in the scorecard. */
  changedCode: number;
}

/** A row of the scorecard split by who wrote the PR. */
export interface PrAuthorScore {
  /** The bot's login; null for the people groups, as in the scorecard. */
  reviewer: string | null;
  kind: ReviewerKind;
  /** The agent product the reviewer bot belongs to; null for any other reviewer. */
  product: AgentProduct | null;
  person: AuthorGroupCounts;
  agent: AuthorGroupCounts;
  /** Of `agent`: the PRs of the reviewer's own product's agent; null when the reviewer has no product. */
  sameProduct: AuthorGroupCounts | null;
}

export interface PrAuthorSection {
  /** PRs of the window by author type. */
  pullRequests: Record<PrAuthorKind, number>;
  /** PRs read before the scan kept who wrote them: out of the cut. */
  withoutAuthorKind: number;
  /** Of `pullRequests.agent`, by product, the most first; a PR with two products counts in both. */
  agentProducts: Array<{ product: AgentProduct; pullRequests: number }>;
  /** In the scorecard's order; a reviewer with no finding on people's or agents' PRs is left out. */
  rows: PrAuthorScore[];
}

export interface ScanReport {
  repo: string;
  since: string;
  until: string;
  classifiers: string[];
  pullRequests: number;
  pullRequestsWithThreads: number;
  /** PRs where GitHub had more threads, comments or commits than the scan reads (`PullRequest.truncated`). */
  truncatedPullRequests: number;
  threads: number;
  classified: number;
  /** Threads with no current verdict: never classified, or replied to after the cached verdict. */
  withoutVerdict: number;
  closure: ClosureCounts;
  closureByKind: Record<ReviewerKind, ClosureCounts>;
  reviewerScorecard: ReviewerScore[];
  /** The scorecard split by who wrote the PR: a person or a coding agent. */
  byPrAuthor: PrAuthorSection;
  /** Each bot of the scorecard, with the cost per finding that changed the code when `costs` has its price. */
  botCosts: BotCostSection;
  severeIgnored: { threads: number; severeThreads: number; prs: Array<{ number: number; url: string }> };
  themes: ThemeStat[];
  newLabels: Array<{ label: string; threads: number }>;
  pathPriors: PathPrior[];
  preflight: PreflightMeasure;
  /** Where a bot is discarded almost always in one path and theme; empty without themes. */
  botNoise: BotNoiseSection;
  /** By path, the peer findings that changed the code and that no bot pointed out; empty without themes. */
  peopleOnly: PeopleOnlySection;
  /** Absent when the scan ran without reading the rules history. */
  teamRules?: TeamRulesSection;
  /** Changes to the bots' review instructions in the clone; absent like `teamRules`. */
  botConfig?: BotConfigSection;
}

/** How a count reads each row: over every reply, or over people's replies alone. */
interface ClosureView {
  closure: (row: FindingRow) => Closure;
  repliedWithoutVerdict: (row: FindingRow) => boolean;
}

const ALL_REPLIES: ClosureView = { closure: (row) => row.closure, repliedWithoutVerdict: (row) => row.repliedWithoutVerdict };
const PEOPLE_REPLIES: ClosureView = {
  closure: (row) => row.closureWithoutBotReplies,
  repliedWithoutVerdict: (row) => row.repliedWithoutPeopleVerdict,
};

function countClosures(rows: readonly FindingRow[], view: ClosureView = ALL_REPLIES): ClosureCounts {
  const counts = { total: rows.length } as ClosureCounts;
  for (const closure of CLOSURES) counts[closure] = 0;
  counts.repliedWithoutVerdict = 0;
  for (const row of rows) {
    counts[view.closure(row)] += 1;
    if (view.repliedWithoutVerdict(row)) counts.repliedWithoutVerdict += 1;
  }
  return counts;
}

const KIND_ORDER: readonly ReviewerKind[] = ["bot", "peer", "self"];

/** GitHub's GraphQL gives a bot's login without the `[bot]` that the REST API and the UI show. */
export function botLogin(login: string): string {
  return `${login.replace(/\[bot\]$/, "")}[bot]`;
}

/**
 * Who opened the finding, for repetition: the person's login, not the scorecard
 * row, so a peer repeating another peer counts even though both are "peers".
 */
function reviewerId(row: FindingRow): string {
  return row.kind === "bot" ? botLogin(row.reviewer) : row.reviewer;
}

interface Repetition {
  repeats: boolean;
  unique: boolean;
}

/** Each classified row against the other reviewers' findings of the same PR; unclassified rows are left out. */
function repetitionByRow(rows: readonly FindingRow[]): Map<FindingRow, Repetition> {
  const byPr = new Map<number, FindingRow[]>();
  for (const row of rows) if (row.theme !== null) byPr.set(row.pr, [...(byPr.get(row.pr) ?? []), row]);
  const repetition = new Map<FindingRow, Repetition>();
  for (const prRows of byPr.values()) {
    for (const group of groupDuplicates(prRows)) {
      for (const row of group) {
        const others = group.filter((other) => reviewerId(other) !== reviewerId(row));
        repetition.set(row, {
          repeats: others.some((other) => Date.parse(other.openedAt) < Date.parse(row.openedAt)),
          unique: others.length === 0,
        });
      }
    }
  }
  return repetition;
}

function reviewerScorecard(rows: readonly FindingRow[], severe: (theme: string) => boolean): ReviewerScore[] {
  const repetition = repetitionByRow(rows);
  const groups = new Map<string, { reviewer: string | null; kind: ReviewerKind; rows: FindingRow[] }>();
  for (const row of rows) {
    const reviewer = row.kind === "bot" ? botLogin(row.reviewer) : null;
    const key = reviewer ?? row.kind;
    const group = groups.get(key) ?? { reviewer, kind: row.kind, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }

  const scores = [...groups.values()].map(({ reviewer, kind, rows: own }): ReviewerScore => {
    const closure = countClosures(own, PEOPLE_REPLIES);
    const resolved = own.filter((row) => row.closureWithoutBotReplies === "resolved_without_record");
    const resolvedChangedLine = resolved.filter((row) => row.outdated).length;
    const classified = own.filter((row) => row.theme !== null);
    const severeRows = classified.filter((row) => severe(row.theme!));
    return {
      reviewer,
      kind,
      findings: own.length,
      prs: new Set(own.map((row) => row.pr)).size,
      closure,
      resolvedChangedLine,
      resolvedUnchanged: resolved.length - resolvedChangedLine,
      changedCode: closure.fixed + resolvedChangedLine + closure.changed_without_record,
      classified: classified.length,
      severe: severeRows.length,
      severeIgnored: severeRows.filter((row) => row.closureWithoutBotReplies === "ignored").length,
      repeats: classified.filter((row) => repetition.get(row)?.repeats).length,
      unique: classified.filter((row) => repetition.get(row)?.unique).length,
    };
  });
  return scores.sort(
    (a, b) =>
      b.findings - a.findings ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      (a.reviewer ?? "").localeCompare(b.reviewer ?? ""),
  );
}

function authorGroup(rows: readonly FindingRow[]): AuthorGroupCounts {
  return { findings: rows.length, prs: new Set(rows.map((row) => row.pr)).size, changedCode: rows.filter(changedCode).length };
}

function byPrAuthor(prs: readonly PullRequest[], rows: readonly FindingRow[], scorecard: readonly ReviewerScore[]): PrAuthorSection {
  const pullRequests: Record<PrAuthorKind, number> = { person: 0, agent: 0, automation: 0 };
  const products = new Map<AgentProduct, number>();
  let withoutAuthorKind = 0;
  for (const pr of prs) {
    const author = prAuthor(pr);
    if (author === null) {
      withoutAuthorKind += 1;
      continue;
    }
    pullRequests[author.kind] += 1;
    for (const product of author.products) products.set(product, (products.get(product) ?? 0) + 1);
  }
  const scores = scorecard.flatMap((score): PrAuthorScore[] => {
    const own = rows.filter((row) => (row.kind === "bot" ? botLogin(row.reviewer) === score.reviewer : row.kind === score.kind && score.reviewer === null));
    const people = own.filter((row) => row.prAuthor?.kind === "person");
    const agents = own.filter((row) => row.prAuthor?.kind === "agent");
    if (people.length === 0 && agents.length === 0) return [];
    const product = score.reviewer === null ? null : reviewerProduct(score.reviewer);
    return [{
      reviewer: score.reviewer,
      kind: score.kind,
      product,
      person: authorGroup(people),
      agent: authorGroup(agents),
      sameProduct: product === null ? null : authorGroup(agents.filter((row) => row.prAuthor?.products.includes(product))),
    }];
  });
  return {
    pullRequests,
    withoutAuthorKind,
    agentProducts: [...products].map(([product, count]) => ({ product, pullRequests: count })).sort((a, b) => b.pullRequests - a.pullRequests || a.product.localeCompare(b.product)),
    rows: scores,
  };
}

/** The code changed after the finding: fixed, resolved with the line changed or changed without a record, over people's replies. */
export function changedCode(row: FindingRow): boolean {
  const closure = row.closureWithoutBotReplies;
  return closure === "fixed" || closure === "changed_without_record" || (closure === "resolved_without_record" && row.outdated);
}

function countBy<T>(items: readonly T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

export function buildReport(input: {
  repo: string;
  since: Date;
  until: Date;
  prs: readonly PullRequest[];
  rows: readonly FindingRow[];
  classifiers: string[];
  /** Extra severe themes from `.apontiq.json`. */
  severeThemes?: readonly string[];
  /** Recorded `apontiq preflight` runs of the repository. */
  preflightRuns?: readonly MeasuredRun[];
  /** `costs` from `.apontiq.json`. */
  costs?: Readonly<Record<string, BotPrice>>;
}): ScanReport {
  const { rows } = input;
  const extraSevere = new Set(input.severeThemes ?? []);
  const severe = (theme: string) => isSevere(theme) || extraSevere.has(theme);
  const classified = rows.filter((row) => row.theme !== null);

  const themes: ThemeStat[] = [];
  for (const [theme, threads] of countBy(classified, (row) => row.theme!)) {
    const themeRows = classified.filter((row) => row.theme === theme);
    themes.push({
      theme,
      severe: severe(theme),
      threads,
      share: threads / classified.length,
      ignored: themeRows.filter((row) => row.closure === "ignored").length,
      prs: new Set(themeRows.map((row) => row.pr)).size,
    });
  }
  themes.sort((a, b) => b.threads - a.threads || a.theme.localeCompare(b.theme));

  const severeRows = classified.filter((row) => severe(row.theme!));
  const severeIgnoredRows = severeRows.filter((row) => row.closure === "ignored");
  const severePrs = new Map(severeIgnoredRows.map((row) => [row.pr, row.prUrl]));

  const scorecard = reviewerScorecard(rows, severe);
  const firstFindingAt = new Map<string, string>();
  for (const row of rows) {
    if (row.kind !== "bot") continue;
    const bot = botLogin(row.reviewer);
    const first = firstFindingAt.get(bot);
    if (first === undefined || Date.parse(row.openedAt) < Date.parse(first)) firstFindingAt.set(bot, row.openedAt);
  }

  const newLabels = [...countBy(classified.filter((row) => row.newLabel), (row) => row.newLabel!)]
    .map(([label, threads]) => ({ label, threads }))
    .sort((a, b) => b.threads - a.threads || a.label.localeCompare(b.label));

  return {
    repo: input.repo,
    since: input.since.toISOString(),
    until: input.until.toISOString(),
    classifiers: input.classifiers,
    pullRequests: input.prs.length,
    pullRequestsWithThreads: input.prs.filter((pr) => pr.threads.length > 0).length,
    truncatedPullRequests: input.prs.filter((pr) => pr.truncated).length,
    threads: rows.length,
    classified: classified.length,
    withoutVerdict: rows.filter((row) => !row.hasVerdict).length,
    closure: countClosures(rows),
    closureByKind: {
      bot: countClosures(rows.filter((row) => row.kind === "bot")),
      peer: countClosures(rows.filter((row) => row.kind === "peer")),
      self: countClosures(rows.filter((row) => row.kind === "self")),
    },
    reviewerScorecard: scorecard,
    byPrAuthor: byPrAuthor(input.prs, rows, scorecard),
    botCosts: botCosts(
      scorecard
        .filter((score) => score.reviewer !== null && score.kind === "bot")
        .map((score) => ({ bot: score.reviewer!, prs: score.prs, findings: score.findings, changedCode: score.changedCode, firstFindingAt: firstFindingAt.get(score.reviewer!)! })),
      input.costs ?? {},
      { since: input.since.toISOString(), until: input.until.toISOString() },
    ),
    botNoise: botNoise(
      // Same closure as the scorecard's: a person's reply with no verdict over people's replies may hide a fix, so it is no discard.
      classified.filter((row) => row.kind === "bot" && !row.repliedWithoutPeopleVerdict).map((row) => ({ bot: botLogin(row.reviewer), path: row.path, theme: row.theme!, accepted: changedCode(row) })),
      severe,
    ),
    peopleOnly: peopleOnly(
      classified.map((row) => ({ pr: row.pr, path: row.path, line: row.line, theme: row.theme!, kind: row.kind, openedAt: row.openedAt, changedCode: changedCode(row) })),
      severe,
    ),
    severeIgnored: {
      threads: severeIgnoredRows.length,
      severeThreads: severeRows.length,
      prs: [...severePrs].map(([number, url]) => ({ number, url })).sort((a, b) => b.number - a.number),
    },
    themes,
    newLabels,
    pathPriors: pathPriors(rows),
    preflight: measurePreflight(input.prs, rows, input.preflightRuns ?? []),
  };
}
