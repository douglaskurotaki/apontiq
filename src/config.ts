import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CLASSIFIER_AUTHS, CLASSIFIER_PROVIDERS, isClassifierAuth, isClassifierProvider, type ClassifierAuth, type ClassifierProvider } from "./classify/factory.ts";
import { isRunAgent, RUN_AGENTS, type RunAgent } from "./agent/run.ts";
import type { BotPrice } from "./domain/bot-cost.ts";
import { parseSince } from "./domain/since.ts";
import { THEME_SLUGS } from "./domain/taxonomy.ts";
import { LocalizedError, type LocalizedText } from "./i18n/localized-error.ts";

/** What a severe finding marked resolved with no record and the line unchanged does to the closure status (ADR-0017). */
export type SilentSevereResolve = "pass" | "pending";
const SILENT_SEVERE_RESOLVE: readonly SilentSevereResolve[] = ["pass", "pending"];

export interface ApontiqConfig {
  /**
   * model unset means the provider default (sonnet for claude, codex's own default);
   * auth unset means the subscription.
   */
  classifier: { provider: ClassifierProvider; model?: string; auth?: ClassifierAuth };
  /**
   * `severeThemes`: seed themes treated as severe on top of the taxonomy's own severe list.
   * `severeResolvers`: logins whose click on "Resolve" still decides a severe finding under `pending`.
   */
  check: { severeThemes: string[]; silentSevereResolve: SilentSevereResolve; severeResolvers: string[] };
  /** History window and cut for the themes `apontiq preflight` predicts. */
  preflight: { window: string; minLift: number; minSupport: number };
  /** Agent of a bare `--run` in `preflight` and `resolve`. */
  run: { agent: RunAgent };
  /** Price of each bot, by login as written, for the scan's cost per finding that changed the code. Absent when unset. */
  costs?: Record<string, BotPrice>;
}

export const CONFIG_FILE = ".apontiq.json";

export const DEFAULT_CONFIG: ApontiqConfig = {
  classifier: { provider: "claude" },
  check: { severeThemes: [], silentSevereResolve: "pass", severeResolvers: [] },
  preflight: { window: "90d", minLift: 2, minSupport: 3 },
  run: { agent: "claude" },
};

export class ConfigError extends LocalizedError {
  override name = "ConfigError";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWindow(value: string): boolean {
  try {
    parseSince(value, new Date());
    return true;
  } catch {
    return false;
  }
}

/** A GitHub user or app login, optionally with the `[bot]` the REST API and the UI add. */
const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\[bot\])?$/;

function isPositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Exactly one of `perPullRequest` and `perMonth`, a positive number; null for anything else. */
function parsePrice(value: unknown): BotPrice | null {
  if (!isRecord(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== 1) return null;
  if (isPositive(value.perPullRequest)) return { perPullRequest: value.perPullRequest };
  if (isPositive(value.perMonth)) return { perMonth: value.perMonth };
  return null;
}

/**
 * An older Action leaves out a top-level key it does not know and fails on an unknown `check` key
 * (ADR-0018), so an option that changes the closure gate goes under `check`, never at the top level.
 */
const CONFIG_KEYS: ReadonlySet<string> = new Set(["classifier", "check", "preflight", "run", "costs"]);
const CHECK_KEYS: ReadonlySet<string> = new Set(["severeThemes", "silentSevereResolve", "severeResolvers"]);

/** Keys of the versions before 0.7.0 and what replaced them; null when nothing did (ADR-0020). */
const RENAMED_CHECK_KEYS: ReadonlyMap<string, string | null> = new Map([
  ["mode", null],
  ["silentGraveResolve", "check.silentSevereResolve"],
  ["graveResolvers", "check.severeResolvers"],
]);
/** `severeThemes` is here for whoever renames the old key without moving it. */
const MOVED_TOP_KEYS: readonly string[] = ["graveThemes", "severeThemes"];

/**
 * The top-level keys of a parsed `.apontiq.json` that this version does not read. A key that moved
 * into `check` is not one of them: the Action leaves unknown keys out, and dropping it would loosen the gate.
 */
export function unknownConfigKeys(raw: unknown): string[] {
  return isRecord(raw) ? Object.keys(raw).filter((key) => !CONFIG_KEYS.has(key) && !MOVED_TOP_KEYS.includes(key)) : [];
}

/** Validates a parsed `.apontiq.json`; missing keys fall back to the defaults. */
export function parseConfig(raw: unknown): ApontiqConfig {
  if (!isRecord(raw)) throw new ConfigError((messages) => messages.config.notAnObject(CONFIG_FILE));
  const errors: LocalizedText[] = [];
  for (const key of unknownConfigKeys(raw)) errors.push((messages) => messages.config.unknownKey(key));
  for (const key of MOVED_TOP_KEYS) {
    if (key in raw) errors.push((messages) => messages.config.renamedKey(key, "check.severeThemes"));
  }

  const config: ApontiqConfig = structuredClone(DEFAULT_CONFIG);

  if (raw.classifier !== undefined) {
    if (!isRecord(raw.classifier)) errors.push((messages) => messages.config.mustBeObject("classifier"));
    else {
      if (raw.classifier.provider !== undefined) {
        if (!isClassifierProvider(raw.classifier.provider)) errors.push((messages) => messages.config.mustBeOneOf("classifier.provider", CLASSIFIER_PROVIDERS));
        else config.classifier.provider = raw.classifier.provider;
      }
      if (raw.classifier.model !== undefined) {
        if (typeof raw.classifier.model !== "string" || !raw.classifier.model.trim()) errors.push((messages) => messages.config.mustBeString("classifier.model"));
        else config.classifier.model = raw.classifier.model.trim();
      }
      if (raw.classifier.auth !== undefined) {
        if (!isClassifierAuth(raw.classifier.auth)) errors.push((messages) => messages.config.mustBeOneOf("classifier.auth", CLASSIFIER_AUTHS));
        else config.classifier.auth = raw.classifier.auth;
      }
    }
  }

  if (raw.check !== undefined) {
    const check = raw.check;
    if (!isRecord(check)) errors.push((messages) => messages.config.mustBeObject("check"));
    else {
      for (const key of Object.keys(check)) {
        const renamed = RENAMED_CHECK_KEYS.get(key);
        if (renamed === null) errors.push((messages) => messages.config.removedMode(`check.${key}`));
        else if (renamed !== undefined) errors.push((messages) => messages.config.renamedKey(`check.${key}`, renamed));
        else if (!CHECK_KEYS.has(key)) errors.push((messages) => messages.config.unknownKey(`check.${key}`));
      }
      if (check.severeThemes !== undefined) {
        if (!Array.isArray(check.severeThemes)) errors.push((messages) => messages.config.mustBeThemeList("check.severeThemes"));
        else {
          for (const theme of check.severeThemes) {
            if (typeof theme === "string" && THEME_SLUGS.includes(theme)) config.check.severeThemes.push(theme);
            else errors.push((messages) => messages.config.unknownTheme("check.severeThemes", JSON.stringify(theme)));
          }
        }
      }
      if (check.silentSevereResolve !== undefined) {
        const value = SILENT_SEVERE_RESOLVE.find((option) => option === check.silentSevereResolve);
        if (value === undefined) errors.push((messages) => messages.config.mustBeOneOf("check.silentSevereResolve", SILENT_SEVERE_RESOLVE));
        else config.check.silentSevereResolve = value;
      }
      if (check.severeResolvers !== undefined) {
        const logins = check.severeResolvers;
        if (!Array.isArray(logins) || !logins.every((login) => typeof login === "string" && login.trim() !== "")) {
          errors.push((messages) => messages.config.mustBeLoginList("check.severeResolvers"));
        } else config.check.severeResolvers = logins.map((login: string) => login.trim());
      }
    }
  }

  if (raw.preflight !== undefined) {
    const preflight = raw.preflight;
    if (!isRecord(preflight)) errors.push((messages) => messages.config.mustBeObject("preflight"));
    else {
      if (preflight.window !== undefined) {
        if (typeof preflight.window === "string" && isWindow(preflight.window)) config.preflight.window = preflight.window;
        else errors.push((messages) => messages.config.invalidWindow("preflight.window"));
      }
      if (preflight.minLift !== undefined) {
        if (typeof preflight.minLift === "number" && Number.isFinite(preflight.minLift) && preflight.minLift > 0) config.preflight.minLift = preflight.minLift;
        else errors.push((messages) => messages.config.mustBePositiveNumber("preflight.minLift"));
      }
      if (preflight.minSupport !== undefined) {
        if (Number.isInteger(preflight.minSupport) && (preflight.minSupport as number) >= 1) config.preflight.minSupport = preflight.minSupport as number;
        else errors.push((messages) => messages.config.mustBePositiveInteger("preflight.minSupport"));
      }
    }
  }

  if (raw.run !== undefined) {
    if (!isRecord(raw.run)) errors.push((messages) => messages.config.mustBeObject("run"));
    else if (raw.run.agent !== undefined) {
      if (!isRunAgent(raw.run.agent)) errors.push((messages) => messages.config.mustBeOneOf("run.agent", RUN_AGENTS));
      else config.run.agent = raw.run.agent;
    }
  }

  if (raw.costs !== undefined) {
    if (!isRecord(raw.costs)) errors.push((messages) => messages.config.mustBeObject("costs"));
    else {
      const costs: Record<string, BotPrice> = {};
      for (const [key, value] of Object.entries(raw.costs)) {
        const login = key.trim();
        const price = parsePrice(value);
        // The report writes an unmatched login inside inline code: only a login's characters keep it there.
        if (!GITHUB_LOGIN.test(login)) errors.push((messages) => messages.config.invalidCostLogin(JSON.stringify(key)));
        else if (price === null) errors.push((messages) => messages.config.invalidCost(`costs.${login}`));
        else costs[login] = price;
      }
      config.costs = costs;
    }
  }

  if (errors.length > 0) throw new ConfigError((messages) => messages.config.invalid(CONFIG_FILE, errors.map((problem) => problem(messages))));
  return config;
}

/** Reads `.apontiq.json` from `root`; absent file means defaults. */
export async function loadConfig(root: string | null, read: (file: string) => Promise<string> = (file) => readFile(file, "utf8")): Promise<ApontiqConfig> {
  if (!root) return structuredClone(DEFAULT_CONFIG);
  let text: string;
  try {
    text = await read(join(root, CONFIG_FILE));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return structuredClone(DEFAULT_CONFIG);
    throw error;
  }
  return parseConfigText(text);
}

/** Parses and validates the text of a `.apontiq.json`. */
export function parseConfigText(text: string): ApontiqConfig {
  return parseConfig(parseConfigJson(text));
}

/** The JSON of a `.apontiq.json`, not yet validated. */
export function parseConfigJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ConfigError((messages) => messages.config.notJson(CONFIG_FILE));
  }
}
