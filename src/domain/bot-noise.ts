import { fileNameOf, isSafePrefix } from "./path-rules.ts";
import { DEFAULT_PRIOR_OPTIONS, pathPrefix, ROOT_PREFIX } from "./priors.ts";
import { OTHER_THEME } from "./taxonomy.ts";

/** The cut: at least this many findings of one bot in one path and theme... */
export const BOT_NOISE_MIN_FINDINGS = 5;
/** ...and at most this share of them changing the code. */
export const BOT_NOISE_MAX_ACCEPTED = 0.2;
export const MAX_BOT_NOISE = 10;

/** What `botNoise` reads of a classified finding a bot opened. */
export interface BotFinding {
  /** Login with `[bot]`. */
  bot: string;
  path: string;
  theme: string;
  /** The code changed after the finding, as the Placar dos revisores counts it. */
  accepted: boolean;
}

export interface BotNoise {
  bot: string;
  prefix: string;
  /** `<prefix>/**`, what the suggested instruction covers. */
  glob: string;
  /** Base of the file name of the suggested instruction, from the prefix and the theme alone. */
  name: string;
  theme: string;
  findings: number;
  discarded: number;
  accepted: number;
}

export interface BotNoiseSection {
  /** At most `MAX_BOT_NOISE`, the most discarded first. */
  entries: BotNoise[];
  /** Entries above the cut that did not fit. */
  omitted: number;
}

/**
 * Where a bot keeps pointing at the same theme in the same path and the team discards almost
 * every finding. A severe theme never shows: Apontiq does not suggest silencing it. A root file
 * or a prefix that cannot go into a glob is left out, as in `apontiq rules`.
 */
export function botNoise(findings: readonly BotFinding[], isSevere: (theme: string) => boolean, limit: number = MAX_BOT_NOISE): BotNoiseSection {
  const groups = new Map<string, BotNoise>();
  for (const finding of findings) {
    if (finding.theme === OTHER_THEME || isSevere(finding.theme)) continue;
    const prefix = pathPrefix(finding.path, DEFAULT_PRIOR_OPTIONS.depth);
    if (prefix === ROOT_PREFIX || !isSafePrefix(prefix)) continue;
    const key = [finding.bot, prefix, finding.theme].join("\0");
    const group = groups.get(key) ?? {
      bot: finding.bot,
      prefix,
      glob: `${prefix}/**`,
      name: `apontiq-${fileNameOf(prefix)}-${finding.theme}`,
      theme: finding.theme,
      findings: 0,
      discarded: 0,
      accepted: 0,
    };
    group.findings += 1;
    if (finding.accepted) group.accepted += 1;
    else group.discarded += 1;
    groups.set(key, group);
  }
  const noisy = [...groups.values()]
    .filter((group) => group.findings >= BOT_NOISE_MIN_FINDINGS && group.accepted <= group.findings * BOT_NOISE_MAX_ACCEPTED)
    .sort((a, b) => b.discarded - a.discarded || a.bot.localeCompare(b.bot) || a.prefix.localeCompare(b.prefix) || a.theme.localeCompare(b.theme));
  return { entries: noisy.slice(0, limit), omitted: Math.max(0, noisy.length - limit) };
}
