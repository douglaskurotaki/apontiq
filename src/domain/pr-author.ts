import type { PullRequest } from "./types.ts";

/** Who wrote a PR: a person, a coding agent, or another bot (Dependabot, Renovate). Values of the `--json`. */
export type PrAuthorKind = "pessoa" | "agente" | "automacao";

export type AgentProduct = "claude" | "copilot";

export interface PrAuthor {
  kind: PrAuthorKind;
  /** The agent's product; null unless `kind` is `agente`. */
  product: AgentProduct | null;
}

/**
 * Bot logins, as GraphQL gives them (no `[bot]`), that open PRs for a coding agent. A new agent
 * goes in only with an official source or GitHub's own data for it, never by guessing a name.
 */
const AGENT_AUTHORS: Readonly<Record<string, AgentProduct>> = {
  claude: "claude",
  "copilot-swe-agent": "copilot",
  copilot: "copilot",
};

/** Lines a coding agent leaves in its commits by default. */
const AGENT_ATTRIBUTIONS: ReadonlyArray<{ product: AgentProduct; pattern: RegExp }> = [
  { product: "claude", pattern: /^co-authored-by:.*<noreply@anthropic\.com>\s*$/i },
  { product: "claude", pattern: /generated with \[?claude code\b/i },
  { product: "copilot", pattern: /^co-authored-by:.*<\d+\+copilot@users\.noreply\.github\.com>\s*$/i },
];

/** Reviewer bots, with `[bot]`, made by the same vendor as an agent. */
const REVIEWER_PRODUCTS: Readonly<Record<string, AgentProduct>> = {
  "claude[bot]": "claude",
  "copilot-pull-request-reviewer[bot]": "copilot",
};

/**
 * The lines of a commit message that can credit it to someone else: co-author trailers and
 * "Generated with" footers. The scan keeps only these, never the rest of the message.
 */
export function attributionLines(message: string): string[] {
  return message
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^co-authored-by:/i.test(line) || /\bgenerated with\b/i.test(line));
}

/**
 * The PR's author type from public signals: the author is an agent's bot, or a commit carries an
 * agent's attribution. Squash merges and removed trailers hide part of the agents, so `pessoa`
 * may be an agent's PR. null for a PR read before the scan kept these signals.
 */
export function prAuthor(pr: Pick<PullRequest, "author" | "authorIsBot" | "commitAttributions">): PrAuthor | null {
  if (pr.authorIsBot === undefined || pr.commitAttributions === undefined) return null;
  if (pr.authorIsBot) {
    const product = AGENT_AUTHORS[pr.author.toLowerCase().replace(/\[bot\]$/, "")];
    return product ? { kind: "agente", product } : { kind: "automacao", product: null };
  }
  for (const line of pr.commitAttributions) {
    const match = AGENT_ATTRIBUTIONS.find((attribution) => attribution.pattern.test(line));
    if (match) return { kind: "agente", product: match.product };
  }
  return { kind: "pessoa", product: null };
}

/** The agent product a reviewer bot belongs to, by its login with `[bot]`; null for any other reviewer. */
export function reviewerProduct(bot: string): AgentProduct | null {
  return REVIEWER_PRODUCTS[bot.toLowerCase()] ?? null;
}
