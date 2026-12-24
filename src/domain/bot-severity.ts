import { reviewerKind } from "./closure.ts";
import { removeAll } from "./comment-text.ts";
import type { ThreadComment } from "./types.ts";

export type SeverityLevel = "highest" | "high" | "medium" | "low";

/** Severity a review bot wrote in its own comment. */
export interface BotSeverity {
  level: SeverityLevel;
  /** The level plus what the bot wrote: `highest (Critical)`, `high (P1)`. */
  label: string;
}

/** What the bot wrote (`Critical`, `P1`): the part of `label` in parentheses. */
export function severityMarker(severity: BotSeverity): string {
  return severity.label.slice(severity.level.length + 2, -1);
}

/** Highest first. */
export const SEVERITY_LEVELS: readonly SeverityLevel[] = ["highest", "high", "medium", "low"];

/** The only level that makes a finding severe (ADR-0007). */
export function isTopSeverity(severity: BotSeverity | null): boolean {
  return severity?.level === "highest";
}

/** The most severe of the given severities; null when there is none. */
export function highestSeverity(severities: readonly (BotSeverity | null)[]): BotSeverity | null {
  let best: BotSeverity | null = null;
  for (const severity of severities) {
    if (severity && (best === null || SEVERITY_LEVELS.indexOf(severity.level) < SEVERITY_LEVELS.indexOf(best.level))) best = severity;
  }
  return best;
}

const CODEX_LEVELS: Record<string, SeverityLevel> = { p0: "highest", p1: "high", p2: "medium", p3: "low" };
const CODERABBIT_LEVELS: Record<string, SeverityLevel> = { critical: "highest", major: "high", minor: "medium", trivial: "low" };

interface Format {
  /** Capture group 1 is the marker the bot wrote (`P1`, `Major`). */
  pattern: RegExp;
  levels: Record<string, SeverityLevel>;
}

/** One row per known bot format; to support a new bot, add a row. */
const FORMATS: readonly Format[] = [
  // Codex review bot: `**<sub><sub>![P1 Badge](https://img.shields.io/badge/P1-orange)</sub></sub>  Title**`
  { pattern: /!\[(P[0-3]) Badge\]\(/i, levels: CODEX_LEVELS },
  // CodeRabbit: `**<picture><img …></picture> Major** · **Functional Correctness**`
  { pattern: /<\/picture>\s*(Critical|Major|Minor|Trivial)\b/i, levels: CODERABBIT_LEVELS },
  // CodeRabbit, older: `_⚠️ Potential issue_ | _🟠 Major_`
  { pattern: /_[^_|\n]*Potential issue_\s*\|\s*_[^\w_]*(Critical|Major|Minor|Trivial)_/iu, levels: CODERABBIT_LEVELS },
];

/** Bots write the severity in the first lines; text further down may quote another comment. */
const HEADER_LENGTH = 500;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;

function marker(raw: string): string {
  return /^p\d$/i.test(raw) ? raw.toUpperCase() : raw[0]!.toUpperCase() + raw.slice(1).toLowerCase();
}

/**
 * Severity written in the RAW body of a bot's comment (before `cleanCommentText`
 * strips the badges), or null when the body carries none. Pure: it does not know
 * who wrote the comment; `openingSeverity` is the gate that does.
 */
export function botSeverity(rawBody: string): BotSeverity | null {
  const header = removeAll(rawBody, HTML_COMMENT).trimStart().slice(0, HEADER_LENGTH);
  for (const { pattern, levels } of FORMATS) {
    const found = header.match(pattern)?.[1];
    const level = found ? levels[found.toLowerCase()] : undefined;
    if (found && level) return { level, label: `${level} (${marker(found)})` };
  }
  return null;
}

/** Severity of a thread's opening comment, trusted only when a bot wrote it: a person can paste a badge. */
export function openingSeverity(opening: ThreadComment, prAuthor: string): BotSeverity | null {
  return reviewerKind(opening, prAuthor) === "bot" ? botSeverity(opening.body) : null;
}
