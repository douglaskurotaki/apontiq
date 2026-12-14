/** A bot's price, as `costs` in `.apontiq.json` writes it, in whatever unit the team uses. */
export type BotPrice = { perPullRequest: number } | { perMonth: number };

/** What `botCosts` reads of a bot's row of the Placar dos revisores. */
export interface BotUsage {
  /** Login with `[bot]`. */
  bot: string;
  /** PRs where the bot opened at least one finding: what counts as a review. */
  prs: number;
  findings: number;
  /** As **Changed the code** counts it in the Placar. */
  changedCode: number;
  /** When the bot's first finding among the scanned PRs was opened. */
  firstFindingAt: string;
}

export interface BotCost {
  bot: string;
  prs: number;
  findings: number;
  findingsPerPr: number;
  changedCode: number;
  /** null when `costs` has no price for the bot. */
  price: BotPrice | null;
  /** Months a monthly price is charged for; null without one. */
  months: number | null;
  /** In the window, in the unit of the price; null without a price. */
  cost: number | null;
  /** null without a price or when no finding changed the code. */
  costPerChangedCode: number | null;
}

export interface BotCostSection {
  /** `.apontiq.json` has some price in `costs`. */
  configured: boolean;
  /** Logins of `costs` that match no bot of the window, as written. */
  unmatched: string[];
  /** One per bot, in the order of `usage`. */
  entries: BotCost[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const DAYS_PER_MONTH = 365.25 / 12;

/** `coderabbitai`, `CodeRabbitAI[bot]` and `coderabbitai[bot]` are the same bot. */
function botKey(login: string): string {
  return `${login.trim().toLowerCase().replace(/\[bot\]$/, "")}[bot]`;
}

/**
 * Each bot's reviews, findings per review and findings that changed the code, with the cost the
 * team's price gives in the window. A monthly price runs from the bot's first finding in the window
 * to the window's end, so a bot turned on halfway is not charged for the months before it.
 */
export function botCosts(
  usage: readonly BotUsage[],
  prices: Readonly<Record<string, BotPrice>>,
  window: { since: string; until: string },
): BotCostSection {
  const byKey = new Map(Object.entries(prices).map(([login, price]) => [botKey(login), price]));
  const seen = new Set(usage.map((entry) => botKey(entry.bot)));
  const until = Date.parse(window.until);
  const entries = usage.map((entry): BotCost => {
    const price = byKey.get(botKey(entry.bot)) ?? null;
    const start = Math.max(Date.parse(window.since), Date.parse(entry.firstFindingAt));
    const months = price && "perMonth" in price ? Math.max(0, until - start) / DAY_MS / DAYS_PER_MONTH : null;
    const cost = price === null ? null : "perMonth" in price ? price.perMonth * months! : price.perPullRequest * entry.prs;
    return {
      bot: entry.bot,
      prs: entry.prs,
      findings: entry.findings,
      findingsPerPr: entry.prs > 0 ? entry.findings / entry.prs : 0,
      changedCode: entry.changedCode,
      price,
      months,
      cost,
      costPerChangedCode: cost !== null && entry.changedCode > 0 ? cost / entry.changedCode : null,
    };
  });
  return {
    configured: byKey.size > 0,
    unmatched: Object.keys(prices).filter((login) => !seen.has(botKey(login))),
    entries,
  };
}
