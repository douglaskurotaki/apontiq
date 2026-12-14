function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The glob syntax Claude Code accepts in the `paths` of a rule: `**` crosses
 * directories (zero or more), `*` and `?` stay inside one, `{a,b}` picks one.
 */
function globToRegExp(glob: string): RegExp {
  const source = glob.replace(/^\.?\//, "");
  let pattern = "";
  let braces = 0;
  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;
    if (char === "*" && source[index + 1] === "*") {
      const slash = source[index + 2] === "/";
      pattern += slash ? "(?:.*/)?" : ".*";
      index += slash ? 2 : 1;
    } else if (char === "*") {
      pattern += "[^/]*";
    } else if (char === "?") {
      pattern += "[^/]";
    } else if (char === "{") {
      braces += 1;
      pattern += "(?:";
    } else if (char === "}" && braces > 0) {
      braces -= 1;
      pattern += ")";
    } else if (char === "," && braces > 0) {
      pattern += "|";
    } else {
      pattern += escapeRegExp(char);
    }
  }
  // An unclosed brace stays literal rather than breaking the whole pattern.
  if (braces > 0) return new RegExp(`^${escapeRegExp(source)}$`);
  return new RegExp(`^${pattern}$`);
}

/** `path` is relative to the repository root, as GitHub gives it. */
export function globMatches(path: string, glob: string): boolean {
  return globToRegExp(glob).test(path);
}

export function matchesAnyGlob(path: string, globs: readonly string[]): boolean {
  return globs.some((glob) => globMatches(path, glob));
}
