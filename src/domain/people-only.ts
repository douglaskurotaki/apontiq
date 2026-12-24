import { groupDuplicates } from "./finding.ts";
import { DEFAULT_PRIOR_OPTIONS, pathPrefix, ROOT_PREFIX } from "./priors.ts";
import { OTHER_THEME } from "./taxonomy.ts";
import type { ReviewerKind } from "./types.ts";

/** The cut: at least this many peer findings in a path that changed the code and that no bot pointed out. */
export const PEOPLE_ONLY_MIN = 3;
export const MAX_PEOPLE_ONLY = 10;

/** What `peopleOnly` reads of a classified finding, of any reviewer: a bot's counts only to tell a peer's apart. */
export interface ReviewedFinding {
  pr: number;
  path: string;
  /** With `theme` and `path`, what `groupDuplicates` compares. */
  line: number | null;
  theme: string;
  kind: ReviewerKind;
  openedAt: string;
  /** The code changed after the finding, as the Placar dos revisores counts it. */
  changedCode: boolean;
}

export interface PeopleOnlyEntry {
  prefix: string;
  /** Peer findings in the path that changed the code. */
  peerChangedCode: number;
  /** Of `peerChangedCode`: no bot in the finding's duplicate group of the PR. */
  peopleOnly: number;
  /** Of `peopleOnly`: severe theme. */
  peopleOnlySevere: number;
  /** Peer findings, whatever their closure, on a spot a bot had pointed out earlier in the PR. */
  repeatedBot: number;
}

export interface PeopleOnlySection {
  /** At most `MAX_PEOPLE_ONLY`, the most `peopleOnly` first. */
  entries: PeopleOnlyEntry[];
  /** Entries above the cut that did not fit. */
  omitted: number;
}

/**
 * Where peers catch what the bots do not: by path, the peer findings that changed
 * the code with no bot in the same duplicate group of the PR. Only peers count, not
 * the PR author on their own PR, and only aggregated by path, never by person.
 */
export function peopleOnly(findings: readonly ReviewedFinding[], isSevere: (theme: string) => boolean, limit: number = MAX_PEOPLE_ONLY): PeopleOnlySection {
  const byPr = new Map<number, ReviewedFinding[]>();
  for (const finding of findings) {
    if (finding.theme !== OTHER_THEME) byPr.set(finding.pr, [...(byPr.get(finding.pr) ?? []), finding]);
  }
  const byPrefix = new Map<string, PeopleOnlyEntry>();
  for (const prFindings of byPr.values()) {
    for (const group of groupDuplicates(prFindings)) {
      const bots = group.filter((finding) => finding.kind === "bot");
      for (const finding of group) {
        if (finding.kind !== "peer") continue;
        const prefix = pathPrefix(finding.path, DEFAULT_PRIOR_OPTIONS.depth);
        if (prefix === ROOT_PREFIX) continue;
        const entry = byPrefix.get(prefix) ?? { prefix, peerChangedCode: 0, peopleOnly: 0, peopleOnlySevere: 0, repeatedBot: 0 };
        if (bots.some((bot) => Date.parse(bot.openedAt) < Date.parse(finding.openedAt))) entry.repeatedBot += 1;
        if (finding.changedCode) {
          entry.peerChangedCode += 1;
          if (bots.length === 0) {
            entry.peopleOnly += 1;
            if (isSevere(finding.theme)) entry.peopleOnlySevere += 1;
          }
        }
        byPrefix.set(prefix, entry);
      }
    }
  }
  const above = [...byPrefix.values()]
    .filter((entry) => entry.peopleOnly >= PEOPLE_ONLY_MIN)
    .sort((a, b) => b.peopleOnly - a.peopleOnly || a.prefix.localeCompare(b.prefix));
  return { entries: above.slice(0, limit), omitted: Math.max(0, above.length - limit) };
}
