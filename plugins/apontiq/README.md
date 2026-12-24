# Apontiq

A skill that makes Claude check a pull request against your team's own review history before you open it, and leaves a recorded decision on every review comment afterwards.

It drives [Apontiq](https://apontiq.com/), a free and open-source CLI. The plugin itself contains only the skill: no hooks, no MCP server and no scripts.

## Install

```
/plugin install apontiq --marketplace douglaskurotaki/apontiq
```

## What you need

- The CLI, installed by you: `npm install -g apontiq` (Node 24 or newer). The plugin does not install it.
- A GitHub login: `gh auth login`, or `GH_TOKEN`.
- One `apontiq scan` in the repository, so there is a review history to read.

## What the skill has Claude run

| When | Command | What it does |
|---|---|---|
| Before opening a PR | `apontiq preflight` | Reads the local diff and the local cache, and prints the review themes those paths tend to get. No network and no model |
| Handling a PR's review | `apontiq resolve` | Reads the PR's review threads from GitHub and prints a brief with the findings that still need a decision |
| After each fix or refusal | `apontiq reply` | **Posts a reply on the PR's review thread, from your GitHub account**, with the commit SHA or the reason for refusing. It never resolves the thread |
| After a scan | `apontiq rules --write` | Writes path rules to `.claude/rules/apontiq/`. It never commits them |

While handling a review, Claude also commits and pushes its fixes to the PR's branch, under your usual permission settings.

## Where your data goes

- There is no Apontiq server, no account and no telemetry. The review history stays in a cache on your machine.
- `scan` and `resolve` classify new review threads through your own Claude Code login, or Codex if you choose it. The comment text goes to Anthropic or OpenAI and, with `scan`, so does the text of your team's rules (CLAUDE.md, AGENTS.md, skills and `.claude/rules/`). The classifier does not receive your files or the diff.
- `apontiq scan --no-classify` and `apontiq resolve --no-classify` send nothing to a model.

The details are in [Data and privacy](https://apontiq.com/guide/privacy).

## Links

[Getting started](https://apontiq.com/guide/getting-started) · [Source](https://github.com/douglaskurotaki/apontiq) · [Issues](https://github.com/douglaskurotaki/apontiq/issues) · MIT license
