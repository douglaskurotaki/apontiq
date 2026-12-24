# Configuration

An optional `.apontiq.json` at the repository root changes the defaults. Flags take precedence over it.

```json
{
  "classifier": { "provider": "claude", "model": "sonnet" },
  "check": { "severeThemes": ["n-plus-1"], "silentSevereResolve": "pass", "severeResolvers": [] },
  "preflight": { "window": "90d", "minLift": 2, "minSupport": 3 },
  "run": { "agent": "claude" },
  "costs": { "coderabbitai[bot]": { "perMonth": 30 }, "copilot-pull-request-reviewer[bot]": { "perPullRequest": 1.18 } }
}
```

| Key | Default | What it does |
|---|---|---|
| `classifier.provider` | `claude` | `claude` or `codex` |
| `classifier.model` | `sonnet` with claude; codex's own default with codex | Classifier model |
| `classifier.auth` | `subscription` | `subscription` (the Claude Code or Codex login) or `api-key`: the classifier uses the API key or cloud account in the environment, billed to it (see [Data and privacy](/guide/privacy#api-key-mode)) |
| `check.severeThemes` | `[]` | Themes this team also treats as severe, on top of the taxonomy's |
| `check.silentSevereResolve` | `pass` | `pass` or `pending`: whether a severe finding marked resolved with no record and the line unchanged still counts as pending in the closure check (see [Severe finding resolved without a record](/commands/status#silent-severe-resolve)) |
| `check.severeResolvers` | `[]` | GitHub logins whose click on "Resolve" still decides a severe finding under `pending` |
| `preflight.window` | `90d` | History window for `preflight` and `rules` (the `--window` flag takes precedence) |
| `preflight.minLift` | `2` | Minimum lift for a theme to enter the predicted review and the path rules of `rules` |
| `preflight.minSupport` | `3` | Minimum number of threads of the theme in the path |
| `run.agent` | `claude` | `claude` or `codex`: the agent for a `--run` with no value in `preflight` and `resolve` |
| `costs` | none | Price of each bot, by login (with or without `[bot]`): `{ "perPullRequest": <number> }` or `{ "perMonth": <number> }`, in the unit your team uses. The `scan` divides it by the findings that changed the code (see [Cost per finding that changed the code](/commands/scan#bot-costs)) |

[`apontiq init`](/commands/init) creates the file with the defaults. An unknown key, a theme that does not exist in the [taxonomy](/guide/how-it-works#themes-and-severe-findings) or a value of the wrong type stops the command with the list of errors. The [GitHub Action](/github-action) reads `.apontiq.json` from the PR's base branch, never from the PR's code. An older Action leaves out, with a warning, a top-level key it does not read, but fails on an unknown key inside `check`.

## Upgrading from 0.6 {#from-0-6}

Up to 0.6, the identifiers were in Portuguese. Version 0.7.0 has them in English, with no aliases: the old names in `.apontiq.json` stop the command, and make the Action publish `failure`, with one error that lists every new name. The text the CLI prints does not change.

1. **`.apontiq.json`.** Rename the keys and the theme slugs in the same PR that updates the Action. That PR itself gets `failure`, because the Action reads the file from the base branch, which still has the old names; the PRs after the merge are fine.

   | Up to 0.6 | From 0.7.0 |
   |---|---|
   | `graveThemes` | `check.severeThemes` (inside `check`) |
   | `check.silentGraveResolve`: `passa`, `pendente` | `check.silentSevereResolve`: `pass`, `pending` |
   | `check.graveResolvers` | `check.severeResolvers` |
   | `check.mode` | Remove it: it never had an effect (see [Warning or blocking](/commands/status#warning-or-blocking)) |

2. **Branch protection.** The commit status is now `apontiq/closure`. If your team requires `apontiq/fechamento`, open a PR with the new version so the new name shows up on GitHub, then swap it in the rule. Until you do, PRs wait for a status that no longer comes.
3. **Cache.** The next `scan` or `status` classifies the threads and the team rules again, once. Until then, `preflight` and `rules` have no themes to work with. The measurement of `preflight` starts over, since the old runs carry the old slugs.
4. **Path rules.** If you use [`rules --write`](/commands/rules), run it again after the `scan`: the bullets open with the new slugs, so `scan` measures them as new rules.
5. **Scripts that read `--json`.** `status` and `resolve` are at `schemaVersion: 3`. `scan` and `preflight` changed in the same way, and now have `schemaVersion: 1`:

   | Up to 0.6 | From 0.7.0 |
   |---|---|
   | States: `pendente`, `corrigido`, `recusado`, `resolvido_sem_registro`, `alterado_sem_registro`, `ignorado` | `pending`, `fixed`, `refused`, `resolved_without_record`, `changed_without_record`, `ignored` |
   | Verdicts: `aceite`, `recusa`, `ambigua`, `sem_resposta` | `accepted`, `refused`, `ambiguous`, `no_reply` |
   | PR author: `pessoa`, `agente`, `automacao` | `person`, `agent`, `automation` |
   | Bot severity: `maxima`, `alta`, `media`, `baixa` | `highest`, `high`, `medium`, `low` |
   | Keys with `grave`: `grave`, `gravePending`, `graveIgnored`, `graveThreads`, `peopleOnlyGrave` | `severe`, `severePending`, `severeIgnored`, `severeThreads`, `peopleOnlySevere` |
   | `summary.graves` in `resolve` | `summary.severe` |
   | `botConfig` changes: `criado`, `alterado`, `apagado` | `created`, `changed`, `removed` |
   | `(raiz)` as a path prefix | `(root)` |

::: details Theme slugs
| Up to 0.6 | From 0.7.0 |
|---|---|
| `spec-nao-trava` | `weak-test` |
| `spec-caso-faltando` | `missing-test-case` |
| `spec-espelho-faltando` | `missing-test-file` |
| `spec-setup-errado` | `wrong-test-setup` |
| `comentario-afirma-sem-trava` | `unverified-comment-claim` |
| `comentario-desatualizado` | `outdated-comment` |
| `descricao-pr-incorreta` | `incorrect-pr-description` |
| `n-mais-1` | `n-plus-1` |
| `sem-teto` | `missing-limit` |
| `migration-schema` | `schema-migration` |
| `query-incorreta` | `incorrect-query` |
| `corrida-lock` | `race-or-lock` |
| `transacao-efeito-colateral` | `transaction-side-effect` |
| `autorizacao-tenant` | `tenant-authorization` |
| `segredo-ou-dado-sensivel` | `secret-or-sensitive-data` |
| `quebra-de-contrato` | `breaking-contract` |
| `validacao-entrada` | `input-validation` |
| `nil-caso-borda` | `nil-or-edge-case` |
| `erro-engolido` | `swallowed-error` |
| `timeout-retry-externo` | `external-timeout-retry` |
| `log-metrica` | `logging-metrics` |
| `convencao-arquitetura` | `architecture-convention` |
| `duplicacao-reuso` | `duplication-reuse` |
| `nomeacao-estilo` | `naming-style` |
| `logica-incorreta` | `incorrect-logic` |
| `outro` | `other` |

`rollout-flag-deploy` keeps its name.
:::

## Environment variables

| Variable | What it does |
|---|---|
| `GH_TOKEN`, `GITHUB_TOKEN` | GitHub token. Without them, the CLI uses the `gh` login (`gh auth token`) |
| `APONTIQ_LANG` | Language of the CLI: a `pt*` value gives Brazilian Portuguese, anything else English. Without it, `LC_ALL`, `LC_MESSAGES` and `LANG` decide (see [Language](/commands/#language)) |
| `APONTIQ_CACHE_DIR` | Cache folder, instead of `~/.cache/apontiq` |
| `XDG_CACHE_HOME` | Cache base when `APONTIQ_CACHE_DIR` is not set |
| `ANTHROPIC_API_KEY`, `CODEX_API_KEY`, `OPENAI_API_KEY`, Bedrock, Vertex, Foundry, Claude Platform on AWS and Claude Models on Google Cloud variables, Anthropic profile and federation variables (`ANTHROPIC_PROFILE`, `ANTHROPIC_FEDERATION_RULE_ID`…) and Codex workload identity variables (`OPENAI_FEDERATION_RULE_ID`, `OPENAI_IDENTITY_TOKEN_FILE`) | Only with `classifier.auth: "api-key"` (or `--classifier-auth api-key`): the classifier's credential. Otherwise Apontiq removes them from every model and agent call ([Data and privacy](/guide/privacy#api-key-mode)) |

## Cache

The cache lives outside the repository, in `~/.cache/apontiq/<owner>/<name>`, and stores the PRs read, the thread classifications, the theme of each team rule and the log of `preflight` runs. Running again only fetches the PRs merged or updated since the previous `scan` (see [Cache and resuming](/commands/scan#cache-and-resuming)) and only classifies new threads and rules, plus the threads that got replies after being classified. Changing the taxonomy version discards what came from the previous version, and `apontiq scan --reclassify` redoes everything.

Two Apontiq processes on the same repository (a local `status` and a `scan`, for example) do not erase each other's classifications: each write rereads the file and merges by thread, keeping the most recent classification. Each PR read by `scan` is its own file, written in one go, so two `scan`s never leave a half-written PR. The files and what each one stores are in [Data and privacy](/guide/privacy#what-stays-in-the-local-cache).
