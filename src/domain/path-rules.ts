import { ROOT_PREFIX, type PathPrior } from "./priors.ts";
import { isSevere, OTHER_THEME, THEME_SLUGS } from "./taxonomy.ts";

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

/** Whether a path prefix can go into a glob, a YAML string and markdown code as it is. */
export function isSafePrefix(prefix: string): boolean {
  return SAFE_PREFIX.test(prefix);
}

/** A theme of a path in the generated file. */
export interface PathRuleTheme {
  theme: string;
  severe: boolean;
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

/** Code points of the readable part of a file name: at 4 bytes each, the name stays under the 255 bytes of a file system. */
const MAX_SLUG = 60;

/** FNV-1a, 32 bits: a short, stable id of a path, with no dependency. */
function hashOf(text: string): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/**
 * The file name of a path, from the path alone: the next run, with other paths in or out of the cut,
 * must find the same file. `db/migrate` becomes `db-migrate`. A path the slug cannot be read back
 * from (a `-` in a directory, a capital, a character the slug drops) or a slug cut for length gets
 * `--` and a hash of the path; a plain slug never has `--`, so the two kinds never meet.
 */
export function fileNameOf(prefix: string): string {
  const full = prefix.toLowerCase().replace(/[^\p{L}\p{N}_.-]+/gu, "-").replace(/^[.-]+|-+$/g, "") || "root";
  const slug = [...full].slice(0, MAX_SLUG).join("").replace(/[.-]+$/, "") || "root";
  const plain = slug === prefix.split("/").join("-") && !prefix.split("/").some((dir) => dir.includes("-"));
  return plain ? slug : `${slug}--${hashOf(prefix)}`;
}

/** The priors grouped into one file per path, with a stable name and the taxonomy themes only. */
export function planPathRules(priors: readonly PathPrior[], extraSevereThemes: readonly string[] = []): PathRulesPlan {
  const extraSevere = new Set(extraSevereThemes);
  const byPrefix = new Map<string, PathRuleTheme[]>();
  const skipped = new Set<string>();
  for (const prior of priors) {
    if (prior.prefix === ROOT_PREFIX || !THEME_SLUGS.includes(prior.theme) || prior.theme === OTHER_THEME) continue;
    if (!isSafePrefix(prior.prefix)) {
      skipped.add(prior.prefix);
      continue;
    }
    const theme = { theme: prior.theme, severe: isSevere(prior.theme) || extraSevere.has(prior.theme), threads: prior.threads, prefixThreads: prior.prefixThreads, share: prior.share, lift: prior.lift };
    byPrefix.set(prior.prefix, [...(byPrefix.get(prior.prefix) ?? []), theme]);
  }

  const files = [...byPrefix.keys()].sort().map((prefix): PathRuleFile => {
    const themes = byPrefix.get(prefix)!.sort((a, b) => b.share - a.share || a.theme.localeCompare(b.theme));
    return { prefix, file: `${GENERATED_RULES_DIR}/${fileNameOf(prefix)}.md`, themes };
  });
  return { files, skipped: skipped.size };
}

export function isGeneratedRulesFile(lines: readonly string[]): boolean {
  return lines.some((line) => line.startsWith(GENERATED_RULES_MARKER));
}

/** The theme a generated bullet opens with (`` `n-plus-1` (severe): … ``), or null. */
export function generatedRuleTheme(text: string): string | null {
  const slug = /^`([a-z0-9-]+)`/.exec(text)?.[1];
  return slug !== undefined && THEME_SLUGS.includes(slug) && slug !== OTHER_THEME ? slug : null;
}
