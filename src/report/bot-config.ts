import { botConfigEffect, type BotConfigChange, type BotConfigEffect } from "../domain/bot-config.ts";
import { BOT_NOISE_MIN_FINDINGS } from "../domain/bot-noise.ts";
import { EFFECT_WINDOW_DAYS } from "../domain/team-rules.ts";
import type { LoadedBotConfig } from "../rules/load-bot-config.ts";
import type { TeamRulesUnavailable } from "../rules/load-team-rules.ts";
import { botLogin, changedCode, type FindingRow } from "./aggregate.ts";

export interface BotConfigChangeReport extends BotConfigChange {
  effect: BotConfigEffect;
}

export type BotConfigSection =
  | TeamRulesUnavailable
  | {
      available: true;
      windowDays: number;
      minFindings: number;
      /** The changes inside the scan window, oldest first. */
      changes: BotConfigChangeReport[];
    };

export function buildBotConfigSection(loaded: LoadedBotConfig, input: { since: Date; until: Date; rows: readonly FindingRow[] }): BotConfigSection {
  if (!loaded.available) return loaded;
  const since = input.since.toISOString();
  const until = input.until.toISOString();
  // Same closure as the scorecard's: a person's reply with no verdict over people's replies may hide a fix, so it is no discard.
  const findings = input.rows
    .filter((row) => row.kind === "bot" && !row.repliedWithoutPeopleVerdict)
    .map((row) => ({ bot: botLogin(row.reviewer), path: row.path, at: row.openedAt, discarded: !changedCode(row) }));
  const changes = loaded.changes
    .filter((change) => Date.parse(change.at) >= input.since.getTime() && Date.parse(change.at) <= input.until.getTime())
    .map((change) => ({ ...change, effect: botConfigEffect(change, findings, { since, until }) }));
  return { available: true, windowDays: EFFECT_WINDOW_DAYS, minFindings: BOT_NOISE_MIN_FINDINGS, changes };
}
