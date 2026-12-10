# Estudo aberto: o que acontece com os achados de review em repositórios públicos

O Apontiq rodou o próprio `scan`, sem classificador, em 24 repositórios públicos ativos que recebem review de bots, e contou o que aconteceu com cada thread de review até o merge do PR. Esta página traz o método, a lista dos repositórios, os números agregados e como reproduzi-los. O que pode e o que não pode ser publicado está no [ADR-0012](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0012-estudo-aberto.md).

## O que medimos

Para cada PR mergeado criado na janela, o `apontiq scan --no-classify` lê as threads de review (um comentário ancorado numa linha do diff, mais as respostas) e dá a cada thread um estado no merge, só por sinais mecânicos:

| Estado | Sinal |
|---|---|
| Corrigido | O autor do PR ou o autor do commit respondeu na thread citando um commit do PR |
| Resolvido, linha alterada | Marcada como resolvida, e a linha mudou depois do comentário (thread desatualizada) |
| Resolvido, sem mudança | Marcada como resolvida, com a linha intacta |
| Alterado sem registro | A linha mudou, a thread não foi resolvida e ninguém citou uma correção |
| Ignorado | Nenhum dos anteriores: não resolvida, linha intacta, nenhuma correção citada |

Cada thread conta para quem a abriu: um bot (conta do tipo Bot), um colega (uma pessoa que não é o autor do PR) ou o autor do PR (self-review). Resposta escrita por bot não é resposta de ninguém, a mesma regra do [Placar dos revisores](/pt-BR/comandos/scan#placar-dos-revisores). Dois números derivados:

- **Mudou o código** soma corrigido, resolvido com a linha alterada e alterado sem registro.
- **Sem resposta de pessoa** é a fatia das threads em que nenhuma pessoa escreveu nada depois do comentário de abertura.

## Como os repositórios foram escolhidos

O critério foi escrito em 2026-12-10, antes de qualquer busca ou `scan`, para a escolha não poder ser ajustada aos resultados. Ele é mecânico: qualquer pessoa pode rodar as mesmas buscas e verificações.

**Janela.** PRs mergeados criados de 2026-09-11 (90 dias antes de 2026-12-10) até o dia do `scan`.

**Universo.** Para cada um destes 10 bots de review, a busca de issues do GitHub `is:pr is:public is:merged merged:2026-11-26..2026-12-09 reviewed-by:app/<bot>`, ordenada pela data de criação (mais novos primeiro), com os 300 primeiros resultados:

`coderabbitai`, `copilot-pull-request-reviewer`, `gemini-code-assist`, `cursor`, `greptile-apps`, `sourcery-ai`, `claude`, `chatgpt-codex-connector`, `qodo-code-review`, `devin-ai-integration`.

O universo é o conjunto dos repositórios desses PRs.

**Ordem.** O universo é ordenado pelo SHA-256 (hex) do `dono/nome` em minúsculas. Ninguém escolhe essa ordem, e ela não favorece tamanho, linguagem nem bot.

**Percurso.** Nessa ordem, um repositório entra quando passa por todas as verificações, nesta ordem:

1. Público, não arquivado e não é fork. Ficam de fora os repositórios do mantenedor do Apontiq e das organizações com que ele trabalha.
2. De 60 a 1.000 PRs mergeados criados na janela (contagem da busca `repo:<dono/nome> is:pr is:merged created:>=2026-09-11`). O piso deixa os repositórios ativos; o teto deixa os do tamanho de um time e mantém o estudo dentro da cota da API do GitHub.
3. Pelo menos 5 pessoas diferentes (contas que não são bots) foram autoras de PRs mergeados criados na janela, contadas nos 100 mais recentes.
4. Um bot abriu pelo menos uma thread de review num dos 50 PRs mergeados mais recentes criados na janela, lendo as 10 primeiras threads de cada PR.
5. No máximo 5 repositórios por linguagem principal (a que o GitHub informa) e 1 por dono.

O percurso para em 24 repositórios.

**Scan.** Cada repositório rodou `apontiq scan --repo <dono/nome> --since 2026-09-11 --no-classify --json`. Um `scan` que parou no limite da API rodou de novo depois que o limite voltou e continuou de onde tinha parado.

## Os repositórios

_Preenchido depois do percurso._

## Resultados

_Preenchido depois dos scans._

## Limites

- **Só sinais mecânicos.** Uma thread só conta como corrigida quando o autor do PR ou o autor do commit cita um commit nela. Uma correção que ninguém registrou aparece como resolvida ou alterada, então a fatia de corrigido é um piso, não uma estimativa das correções reais.
- **Resolvido é sinal, não prova.** A linha de uma thread resolvida pode ter mudado por outro motivo, e uma thread resolvida com a linha intacta pode ter sido corrigida em outro ponto do arquivo.
- **Sem classificador.** A recusa com motivo (`recusado`), os temas graves e a repetição do mesmo achado por dois revisores dependem do classificador e ficam fora deste estudo. Uma recusa aparece aqui como resolvida ou ignorada.
- **O que o `scan` lê.** As 100 primeiras threads, os 20 primeiros comentários de cada thread e os 100 últimos commits de cada PR. Só PRs mergeados: um PR fechado sem merge fica de fora.
- **90 dias.** Uma janela, lida uma vez. Uma thread resolvida depois do `scan` não aparece.
- **Código aberto público não é time de empresa.** Mantenedores, contribuidores de fora e hábitos de review mudam, e cada repositório configura os bots do seu jeito (caminhos, limiares, plano). A linha de um bot mistura essas configurações.
- **Repositório grande pesa mais.** As fatias somadas são dominadas pelos repositórios com mais threads. A mediana entre os repositórios aparece ao lado.
- **A linha de um bot fala do time tanto quanto do bot.** Ela descreve o que esses repositórios fizeram com os achados do bot, não a qualidade do bot.

## Como reproduzir

O Placar dos revisores está na branch `main` e sai na próxima versão do npm depois da 0.1.2. Até lá, rode a partir de um clone:

```bash
git clone https://github.com/douglaskurotaki/apontiq && cd apontiq && npm ci
npm run dev -- scan --repo dono/nome --since 2026-09-11 --no-classify --json --out dono__nome.json
```

Cada JSON tem o `closureByKind` (o fechamento por tipo de revisor) e o `reviewerScorecard` (uma linha por bot, mais os colegas e o autor do PR, com `findings`, `closure`, `resolvedChangedLine`, `resolvedUnchanged` e `changedCode`). As fatias somadas são a soma dessas contagens entre os repositórios, dividida pela soma das threads. "Sem resposta de pessoa" sai dos PRs do cache (`$APONTIQ_CACHE_DIR/<dono>/<nome>/pull-requests/`): uma thread cujos comentários depois do primeiro são todos de bots, ou que não tem nenhum.
