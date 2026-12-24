# Configuração

Um `.apontiq.json` opcional na raiz do repositório muda os padrões. As flags têm precedência sobre ele.

```json
{
  "classifier": { "provider": "claude", "model": "sonnet" },
  "check": { "severeThemes": ["n-plus-1"], "silentSevereResolve": "pass", "severeResolvers": [] },
  "preflight": { "window": "90d", "minLift": 2, "minSupport": 3 },
  "run": { "agent": "claude" },
  "costs": { "coderabbitai[bot]": { "perMonth": 30 }, "copilot-pull-request-reviewer[bot]": { "perPullRequest": 1.18 } }
}
```

| Chave | Padrão | O que faz |
|---|---|---|
| `classifier.provider` | `claude` | `claude` ou `codex` |
| `classifier.model` | `sonnet` no claude; o do próprio codex no codex | Modelo do classificador |
| `classifier.auth` | `subscription` | `subscription` (o login do Claude Code ou do Codex) ou `api-key`: o classificador usa a chave de API ou a conta de nuvem do ambiente, cobrado nela (veja [Dados e privacidade](/pt-BR/guia/privacidade#modo-api-key)) |
| `check.severeThemes` | `[]` | Temas que este time também trata como graves, além dos da taxonomia |
| `check.silentSevereResolve` | `pass` | `pass` ou `pending`: se um achado grave marcado como resolvido sem registro e com a linha intacta continua pendente no check de fechamento (veja [Grave resolvido sem registro](/pt-BR/comandos/status#grave-resolvido-sem-registro)) |
| `check.severeResolvers` | `[]` | Logins do GitHub cujo clique em "Resolve" ainda decide um achado grave com `pending` |
| `preflight.window` | `90d` | Janela do histórico do `preflight` e do `rules` (a flag `--window` tem precedência) |
| `preflight.minLift` | `2` | Lift mínimo para um tema entrar no review previsto e nas regras por caminho do `rules` |
| `preflight.minSupport` | `3` | Mínimo de threads do tema no caminho |
| `run.agent` | `claude` | `claude` ou `codex`: o agente de um `--run` sem valor no `preflight` e no `resolve` |
| `costs` | nenhum | Preço de cada bot, pelo login (com ou sem `[bot]`): `{ "perPullRequest": <número> }` ou `{ "perMonth": <número> }`, na unidade que o time usa. O `scan` o divide pelos achados que mudaram o código (veja [Custo por achado que mudou o código](/pt-BR/comandos/scan#custo-dos-bots)) |

O [`apontiq init`](/pt-BR/comandos/init) cria o arquivo com os padrões. Chave desconhecida, tema que não existe na [taxonomia](/pt-BR/guia/como-funciona#temas-e-graves) ou valor de tipo errado param o comando com a lista de erros. A [GitHub Action](/pt-BR/github-action) lê o `.apontiq.json` da branch base do PR, nunca do código do PR. Uma Action mais antiga deixa de fora, com aviso, uma chave de topo que não lê, mas falha numa chave desconhecida dentro de `check`.

## Vindo da 0.6 {#da-0-6}

Até a 0.6, os identificadores eram em português. A 0.7.0 os tem em inglês, sem aceitar os antigos: um nome antigo no `.apontiq.json` para o comando, e faz a Action publicar `failure`, com um erro que lista todos os nomes novos. O texto que a CLI mostra não muda.

1. **`.apontiq.json`.** Troque as chaves e os slugs de tema no mesmo PR que atualiza a Action. Esse PR recebe `failure`, porque a Action lê o arquivo da branch base, que ainda tem os nomes antigos; os PRs depois do merge ficam certos.

   | Até a 0.6 | A partir da 0.7.0 |
   |---|---|
   | `graveThemes` | `check.severeThemes` (dentro de `check`) |
   | `check.silentGraveResolve`: `passa`, `pendente` | `check.silentSevereResolve`: `pass`, `pending` |
   | `check.graveResolvers` | `check.severeResolvers` |
   | `check.mode` | Tire: nunca teve efeito (veja [Aviso ou bloqueio](/pt-BR/comandos/status#aviso-ou-bloqueio)) |

2. **Proteção de branch.** O commit status agora é `apontiq/closure`. Se o time exige o `apontiq/fechamento`, abra um PR com a versão nova, para o nome novo aparecer no GitHub, e troque na regra. Até lá, os PRs esperam um status que não vem mais.
3. **Cache.** O próximo `scan` ou `status` classifica de novo as threads e as Regras do time, uma vez. Até lá, o `preflight` e o `rules` ficam sem temas para usar. A medição do `preflight` recomeça, porque as execuções antigas têm os slugs antigos.
4. **Regras por caminho.** Se você usa o [`rules --write`](/pt-BR/comandos/rules), rode de novo depois do `scan`: os bullets abrem com os slugs novos, então o `scan` os mede como regras novas.
5. **Scripts que leem o `--json`.** O `status` e o `resolve` estão na `schemaVersion: 3`. O `scan` e o `preflight` mudaram do mesmo jeito e agora têm `schemaVersion: 1`:

   | Até a 0.6 | A partir da 0.7.0 |
   |---|---|
   | Estados: `pendente`, `corrigido`, `recusado`, `resolvido_sem_registro`, `alterado_sem_registro`, `ignorado` | `pending`, `fixed`, `refused`, `resolved_without_record`, `changed_without_record`, `ignored` |
   | Vereditos: `aceite`, `recusa`, `ambigua`, `sem_resposta` | `accepted`, `refused`, `ambiguous`, `no_reply` |
   | Autor do PR: `pessoa`, `agente`, `automacao` | `person`, `agent`, `automation` |
   | Severidade do bot: `maxima`, `alta`, `media`, `baixa` | `highest`, `high`, `medium`, `low` |
   | Chaves com `grave`: `grave`, `gravePending`, `graveIgnored`, `graveThreads`, `peopleOnlyGrave` | `severe`, `severePending`, `severeIgnored`, `severeThreads`, `peopleOnlySevere` |
   | `summary.graves` no `resolve` | `summary.severe` |
   | Mudanças do `botConfig`: `criado`, `alterado`, `apagado` | `created`, `changed`, `removed` |
   | `(raiz)` como prefixo de caminho | `(root)` |

::: details Slugs de tema
| Até a 0.6 | A partir da 0.7.0 |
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

O `rollout-flag-deploy` mantém o nome.
:::

## Variáveis de ambiente

| Variável | O que faz |
|---|---|
| `GH_TOKEN`, `GITHUB_TOKEN` | Token do GitHub. Sem eles, a CLI usa o login do `gh` (`gh auth token`) |
| `APONTIQ_LANG` | Idioma da CLI: um valor `pt*` dá pt-BR, e qualquer outro, inglês. Sem ela, decidem `LC_ALL`, `LC_MESSAGES` e `LANG` (veja [Idioma](/pt-BR/comandos/#idioma)) |
| `APONTIQ_CACHE_DIR` | Pasta do cache, no lugar de `~/.cache/apontiq` |
| `XDG_CACHE_HOME` | Base do cache quando `APONTIQ_CACHE_DIR` não está definido |
| `ANTHROPIC_API_KEY`, `CODEX_API_KEY`, `OPENAI_API_KEY`, variáveis do Bedrock, do Vertex, do Foundry, do Claude Platform on AWS e do Claude Models on Google Cloud, do perfil e da federação da Anthropic (`ANTHROPIC_PROFILE`, `ANTHROPIC_FEDERATION_RULE_ID`…) e da identidade de workload do Codex (`OPENAI_FEDERATION_RULE_ID`, `OPENAI_IDENTITY_TOKEN_FILE`) | Só com `classifier.auth: "api-key"` (ou `--classifier-auth api-key`): a credencial do classificador. Fora disso, o Apontiq as tira de toda chamada de modelo e de agente ([Dados e privacidade](/pt-BR/guia/privacidade#modo-api-key)) |

## Cache

O cache fica fora do repositório, em `~/.cache/apontiq/<dono>/<nome>`, e guarda os PRs lidos, as classificações das threads, o tema de cada Regra do time e o registro das execuções do `preflight`. Rodar de novo só busca os PRs mergeados ou atualizados depois do `scan` anterior (veja [Cache e retomada](/pt-BR/comandos/scan#cache-e-retomada)) e só classifica as threads e as regras novas, e as threads que receberam respostas depois de classificadas. Mudar a versão da taxonomia descarta o que veio da versão anterior, e `apontiq scan --reclassify` refaz tudo.

Dois processos do Apontiq no mesmo repositório (o `status` local e um `scan`, por exemplo) não apagam as classificações um do outro: cada gravação relê o arquivo e mescla por thread, ficando com a classificação mais recente. Cada PR lido pelo `scan` é um arquivo próprio, gravado de uma vez, então dois `scan`s nunca deixam um PR pela metade. Os arquivos e o que cada um guarda estão em [Dados e privacidade](/pt-BR/guia/privacidade#o-que-fica-em-cache-local).
