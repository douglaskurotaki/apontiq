# Path rules: `apontiq rules`

Turns the predicted review by path into rules that Claude Code loads only when it works on those files. Where the review keeps pointing at the same theme, `rules` writes a file in `.claude/rules/apontiq/` with the path in the front matter and, for each theme, what to check. The agent then reads the rule while it writes the code, before anyone opens the PR, without anyone remembering to run [`preflight`](/commands/preflight).

```bash
apontiq scan --since 6m             # once, to get a cache with themes
apontiq rules                       # shows the files it would write
apontiq rules --write               # writes them; review the diff and commit
```

````markdown
# Path rules for acme/api

2 paths with a theme above the cut (lift ≥ 2× and at least 3 threads of the theme) in the review history from Sep 8, 2026 to Dec 7, 2026.

Nothing was written: run `apontiq rules --write` to write these files, then review the diff and commit.

## `.claude/rules/apontiq/db-migrate.md` (new file)

```markdown
---
paths:
  - "db/migrate/**"
---
<!-- apontiq:rules · Written by `apontiq rules --write` from the review history of acme/api. Delete this line to make the file yours: Apontiq will leave it alone. -->

# Review history: db/migrate

- `schema-migration`: review keeps pointing at this under `db/migrate/`. Before you finish a change here, check: dangerous migration (lock on a large table, a change that is not instant), hand-edited schema, missing index.
  <!-- 12 of 20 review threads under db/migrate/ (60%, 7.5× the repository) -->
```
…
````

With `--write`, the output lists what happened to each file:

```markdown
- `.claude/rules/apontiq/app-graphql-types.md`: new file
- `.claude/rules/apontiq/db-migrate.md`: unchanged

Review the diff (`git status`, `git diff`) and commit the files you want to keep.
```

## Options

| Option | Default | What it does |
|---|---|---|
| `--repo <owner/name>` | `origin` remote | Repository whose cache is used |
| `--window <window>` | `preflight.window`, or `90d` | History considered: `90d`, `6w`, `6m`, `1y` or `YYYY-MM-DD` |
| `--write` | — | Writes the files instead of showing them |

## How it works

- **Same cut as `preflight`:** a path gets a file when some theme shows up at least `preflight.minLift` times more often there than in the whole repository, with at least `preflight.minSupport` threads of that theme, in a path with at least 10 threads (see [Configuration](/guide/configuration)). Paths are cut into prefixes of up to 3 directories, as in the scan report. Files at the repository root and the `other` theme are left out.
- **No network, no model:** it only reads the `scan` cache and writes inside the clone. It must run inside a clone of the repository. Without a scan cache, it exits with an error and tells you to run `apontiq scan` first. When no path makes the cut, it says so and what to do.
- **Only Apontiq text in the file:** the path, the theme slug, the theme's description in the taxonomy and the counts. No review comment text goes in, because comments are written by anyone and the rules file is read by every agent session that touches the path ([ADR-0016](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0016-regras-por-caminho-sem-agente.md)). A path whose name has a character other than letters, digits, `_`, `.`, `-`, `@`, `+` and `/` (a quote, a backtick, a glob character, a space) is left out, and the output says how many.
- **File names:** the name comes from the path alone, so the next run finds the same file: `db/migrate` becomes `db-migrate.md`. A path whose name cannot be read back from that form (a `-` or a capital in a directory, a character the name drops) or that is too long gets a short hash of the path: `app-a-b--87d130fb.md`.
- **Who owns the file:** the line `<!-- apontiq:rules … -->` marks a file as generated. `--write` creates the new files and rewrites only the ones that still have the marker. Delete the marker to keep a file as your own: Apontiq will not touch it again, and the output shows it as left as is. Nothing is deleted, committed or pushed. If a symbolic link takes `.claude`, a folder under it or a generated file outside the clone, the command stops before writing anything and says which file.
- **Stable rules:** the text of each bullet does not change between runs; the counts live in the comment below it. That matters for the measurement: an edited bullet is a new rule for the `scan`, which would restart its before-and-after comparison. Two things rewrite the text: a run with the CLI in another [language](/commands/#language), so keep one language per repository, and a theme that enters or leaves `check.severeThemes` in `.apontiq.json`, which adds or drops "(severe)" in its bullet. After either one, the `scan` measures the bullet as a new rule.
- **Measured by the scan:** the next [`scan`](/commands/scan#team-rules) reads the generated rules in the "Team rules" section, takes the theme from the slug at the start of each bullet (without calling the classifier) and compares the theme's share before and after the rule came in, counting only the threads under the file's path. [`preflight`](/commands/preflight) also lists a generated rule when the diff touches its path.
