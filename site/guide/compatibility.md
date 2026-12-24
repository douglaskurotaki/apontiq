# Compatibility

What you can rely on when you update Apontiq, so that a script, a team configuration or a branch rule does not break.

::: warning This starts at 1.0
Up to 1.0, a minor version (0.7, 0.8) can still change what is on this page. The [CHANGELOG](https://github.com/douglaskurotaki/apontiq/blob/main/CHANGELOG.md) marks each break, and [Configuration](/guide/configuration#from-0-6) has the steps for the last one. Until then, pin a version: `npx apontiq@0.7.0`, or the exact tag of the [Action](/github-action).
:::

## What stays the same within a major version

| Surface | What does not change |
|---|---|
| Commands and flags | The names, what they do and the defaults of everything `--help` lists |
| `--json` | Within a `schemaVersion`, keys are only added. A new `schemaVersion` only comes with a new major version |
| [`.apontiq.json`](/guide/configuration) | The keys, the values and the defaults. A file that is valid stays valid |
| [GitHub Action](/github-action) | The inputs, the permissions it asks for and the `apontiq/closure` context. A new input is optional |
| Closure status | What gives `failure`. A stricter rule comes turned off, inside `check` |
| Exit code | 0 is success, anything else is a failure. With [`--run`](/commands/run), it is the agent's exit code |
| Identifiers | The [states](/guide/how-it-works#finding-and-closure) and the [theme slugs](/guide/how-it-works#themes-and-severe-findings) |

## What can change in any version

- The text of the markdown and HTML reports, of the brief, of the generated rules and of the errors. To read the output from a script, use `--json`.
- The theme the model gives to a thread: the same thread can get another theme on another run.
- The default model, which follows the names the vendors use.
- The cache format. A new version reads the old cache or discards it and classifies again.
- The minimum versions of Claude Code and Codex.
- Anything `--help` does not list.

## What a minor version can add

- A key in `--json`, so ignore the ones you do not know.
- A theme in the taxonomy, never a severe one: a new severe theme would make the closure status stricter for everyone.
- A key in `.apontiq.json`. The promise is about a new version reading an old file, not the other way around: an older CLI stops on a key it does not know, and an older Action leaves out a top-level key, with a warning.

## How something goes away

What is going to be removed says so for at least one minor version, and only leaves in the next major. A minimum Node version only goes up in a major.

There is one exception: a security fix, or a fix for a closure status that said `success` when it should not, can come in a patch. The CHANGELOG entry starts by saying so.
