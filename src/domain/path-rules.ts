import { ROOT_PREFIX, type PathPrior } from "./priors.ts";
import { isGrave, OTHER_THEME, THEME_SLUGS } from "./taxonomy.ts";

/** Where `apontiq rules --write` puts its files, relative to the repository root. */
export const GENERATED_RULES_DIR = ".claude/rules/apontiq";

/**
 * The line that marks a rules file as written by `apontiq rules`. A file without it is
 * the team's, and the command never touches it; the scan reads the theme of its bullets.
 */
export const GENERATED_RULES_MARKER = "<!-- apontiq:rules";

// The prefix goes into a YAML string, a glob and markdown code: a quote, a backtick,
// a glob character or a control character would change what the rule says or loads.
const SAFE_PREFIX = /^[\p{L}\p{N}_.@+-]+(\/[\p{L}\p{N}_.@+-]+)*$/u;

/** A theme of a path in the generated file. */
export interface PathRuleTheme {
  theme: string;
  grave: boolean;
  threads: number;
  prefixThreads: number;
  share: number;
  lift: number;
}

/** One generated file: the rules of one path. */
export interface PathRuleFile {
  prefix: string;
  /** Relative to the repository root. */
  file: string;
  themes: PathRuleTheme[];
}

export interface PathRulesPlan {
  files: PathRuleFile[];
  /** Prefixes with a theme above the cut whose name cannot go into a glob. */
  skipped: number;
}

function slugOf(prefix: string): string {
  return prefix.toLowerCase().replace(/[^\p{L}\p{N}_.-]+/gu, "-").replace(/^[.-]+|-+$/g, "") || "root";
}

/** The priors grouped into one file per path, with a stable name and the taxonomy themes only. */
export function planPathRules(priors: readonly PathPrior[], extraGraveThemes: readonly string[] = []): PathRulesPlan {
  const extraGrave = new Set(extraGraveThemes);
  const byPrefix = new Map<string, PathRuleTheme[]>();
  const skipped = new Set<string>();
  for (const prior of priors) {
    if (prior.prefix === ROOT_PREFIX || !THEME_SLUGS.includes(prior.theme) || prior.theme === OTHER_THEME) continue;
    if (!SAFE_PREFIX.test(prior.prefix)) {
      skipped.add(prior.prefix);
      continue;
    }
    const theme = { theme: prior.theme, grave: isGrave(prior.theme) || extraGrave.has(prior.theme), threads: prior.threads, prefixThreads: prior.prefixThreads, share: prior.share, lift: prior.lift };
    byPrefix.set(prior.prefix, [...(byPrefix.get(prior.prefix) ?? []), theme]);
  }

  const used = new Set<string>();
  const files = [...byPrefix.keys()].sort().map((prefix): PathRuleFile => {
    const slug = slugOf(prefix);
    let name = slug;
    for (let n = 2; used.has(name); n++) name = `${slug}-${n}`;
    used.add(name);
    const themes = byPrefix.get(prefix)!.sort((a, b) => b.share - a.share || a.theme.localeCompare(b.theme));
    return { prefix, file: `${GENERATED_RULES_DIR}/${name}.md`, themes };
  });
  return { files, skipped: skipped.size };
}

export function isGeneratedRulesFile(lines: readonly string[]): boolean {
  return lines.some((line) => line.startsWith(GENERATED_RULES_MARKER));
}

/** The theme a generated bullet opens with (`` `n-mais-1` (severe): … ``), or null. */
export function generatedRuleTheme(text: string): string | null {
  const slug = /^`([a-z0-9-]+)`/.exec(text)?.[1];
  return slug !== undefined && THEME_SLUGS.includes(slug) && slug !== OTHER_THEME ? slug : null;
}
