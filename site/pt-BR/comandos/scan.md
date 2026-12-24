# Diagnóstico: `apontiq scan`

Mede o review de um repositório a partir dos PRs mergeados: quanto fecha, sobre o que é e onde cada tema aparece.

```bash
cd ~/codigo/meu-repo
apontiq scan                          # últimos 6 meses do remote origin
apontiq scan --since 90d --out diagnostico.md
apontiq scan --out diagnostico.html        # uma página para mandar a quem não usa terminal
apontiq scan --repo dono/nome --max-prs 100 --model haiku
apontiq scan --classifier codex       # classifica pelo Codex em vez do Claude
apontiq scan --classifier-auth api-key   # cobra na chave de API do ambiente, não na assinatura
apontiq scan --no-classify            # só o fechamento, sem chamar o classificador
apontiq scan --refresh                # ignora os PRs do cache e lê a janela de novo
```

```
# Diagnóstico de review: dono/nome

PRs mergeados criados de 07/06/2026 a 07/12/2026.

| | |
|---|---|
| PRs | 80 (61 com threads de review) |
| Threads | 289 |
| Classificadas | 289, com claude-code:haiku |

## Fechamento

Estado de cada achado no merge. **Ignorado**: nenhuma resposta com decisão, thread não resolvida e código intocado.

| Revisor | Threads | Corrigido | Recusado | Resolvido sem registro | Alterado sem registro | Ignorado |
|---|---|---|---|---|---|---|
| Bot | 170 | 12% | 4,1% | 31% | 22% | 31% |
…
```

Depois do fechamento vêm os achados graves ignorados, o Placar dos revisores, o Placar por autor do PR, o custo por achado que mudou o código, o ruído dos bots por caminho, onde só as pessoas apontam, os temas, o review previsto por caminho, as Regras do time, as mudanças na configuração dos bots e a medição do preflight (veja [O que o relatório mostra](#o-que-o-relatorio-mostra)). O relatório e as linhas de progresso seguem o [idioma](/pt-BR/comandos/#idioma) da CLI: pt-BR com locale `pt*`, inglês nos outros. O `--json` é o mesmo nos dois idiomas.

## Opções

| Opção | Padrão | O que faz |
|---|---|---|
| `--repo <dono/nome>` | remote `origin` | Repositório analisado |
| `--since <janela>` | `6m` | `90d`, `6w`, `6m`, `1y` ou `AAAA-MM-DD` |
| `--max-prs <n>` | todos | Usa só os n PRs mais novos da janela |
| `--refresh` | — | Ignora os PRs do cache e lê a janela de novo no GitHub (veja [Cache e retomada](#cache-e-retomada)) |
| `--classifier <nome>` | `claude` | `claude` (`claude -p`) ou `codex` (`codex exec`) |
| `--model <modelo>` | `sonnet` no claude; o do próprio codex no codex | Modelo do classificador (`haiku`, `sonnet`, `opus`… no Claude) |
| `--classifier-auth <modo>` | `subscription` | `subscription` ou `api-key`: com `api-key`, o classificador usa a chave de API ou a conta de nuvem do ambiente (veja [Classificar com chave de API](/pt-BR/guia/privacidade#modo-api-key)) |
| `--batch-size <n>` | `30` | Threads por chamada ao classificador |
| `--concurrency <n>` | `2` | Chamadas em paralelo |
| `--reclassify` | — | Classifica de novo o que já está no cache |
| `--no-classify` | — | Não chama o classificador; usa só os temas que já estão no cache |
| `--json` | — | Relatório em JSON, com `schemaVersion: 1` como primeira chave. Chaves novas podem aparecer; as existentes não mudam de nome nem somem dentro da mesma versão |
| `--out <arquivo>` | stdout | Grava o relatório num arquivo; um arquivo terminado em `.html` ou `.htm` recebe uma página web (veja [Página HTML](#pagina-html)) |

A linha de progresso `N PRs lidos (mais antigo: <data>)` traz a data do PR mais antigo lido **dentro da janela**: a página que chega ao início da janela também traz PRs anteriores, e a data deles fica de fora. No `apontiq scan --json`, toda contagem que o relatório mostra em porcentagem vem com essa porcentagem, arredondada como no markdown: `closurePercentages`, `closureByKindPercentages` e um campo `percent` ou `percentages` ao lado das contagens do Placar, dos temas, dos caminhos, das Regras do time e da medição do preflight. 10 de 16 dá `63` no JSON e `63%` no markdown; uma amostra vazia dá `null`. As duas colunas em que o markdown divide Ignorado quando alguma thread fica sem veredito saem sempre no JSON, como `noReply` e `repliedWithoutVerdict`, ao lado de `ignored`. As contagens e os valores exatos de `share` não mudam.

```json
"closure": { "total": 16, "fixed": 6, "refused": 0, "resolved_without_record": 0, "changed_without_record": 0, "ignored": 10, "repliedWithoutVerdict": 0 },
"closurePercentages": { "fixed": 38, "refused": 0, "resolved_without_record": 0, "changed_without_record": 0, "ignored": 63, "noReply": 63, "repliedWithoutVerdict": 0 }
```

Para referência de tempo: 80 PRs de um repositório público grande deram 289 threads, classificadas em cerca de 1 minuto. Dentro de um clone, a primeira execução também liga as Regras do time a temas (veja [Regras do time](#regras-do-time)), e essa parte é a mais lenta: algumas centenas de regras levam alguns minutos, com o progresso no log (`Regras: 40/180`). O resultado fica no cache, então as execuções seguintes pulam essa etapa.

### Quando o classificador não está logado {#login-do-classificador}

Se o `claude -p` ou o `codex exec` falha por autenticação (sem login, login não lido, sessão expirada, chave de API pedida), o scan para no primeiro lote que falha assim, com a causa e o próximo passo, em vez de tentar todos os lotes para falhar do mesmo jeito:

```
$ apontiq scan
Classificando 289 threads em 10 lote(s) com claude-code:sonnet…
apontiq: O classificador não conseguiu entrar: claude -p sem login válido (Not logged in · Please run /login). Rode `claude` para entrar com a sua assinatura, ou use `--no-classify` para seguir só com o fechamento mecânico.
```

No Codex, o próximo passo é `codex login`. Com `--classifier-auth api-key`, a mensagem diz que a CLI recusou a credencial do ambiente e aponta a chave (`ANTHROPIC_API_KEY`, ou `CODEX_API_KEY`/`OPENAI_API_KEY`) em vez do login; sem credencial nenhuma, o scan para antes de ler o GitHub (veja [Classificar com chave de API](/pt-BR/guia/privacidade#modo-api-key)). O comando sai com código 1. O que os lotes anteriores já classificaram fica no cache. Qualquer outro erro de lote segue como sempre: um lote posterior que falha é pulado, o log diz qual, e a próxima execução tenta de novo.

## Cache e retomada

O `scan` grava no [cache local](/pt-BR/guia/privacidade#o-que-fica-em-cache-local) os PRs mergeados que lê, a cada página de 20, então nunca perde o que já leu.

- **Execuções seguintes.** Um `scan` novo parte do cache e pede ao GitHub só o que falta: os PRs mergeados ou atualizados depois do scan anterior, pela data de atualização, então um PR aberto antes do último scan e mergeado depois também entra; e, quando a janela vai mais para trás que o cache, os PRs mais antigos.
- **Limite da API.** Quando o GitHub recusa uma consulta por limite de taxa, o `scan` para com código de saída 1, diz quantos PRs já estão no cache e a que horas o limite volta (no horário local), e rodar o mesmo comando de novo continua de onde parou. Ele não espera o limite sozinho.
- **O que o cache não vê.** Cada PR fica como foi lido. Uma resposta tardia ou uma thread resolvida depois do merge só entra se o GitHub mudar a data de atualização do PR. O `--refresh` ignora os PRs do cache e lê a janela inteira de novo; as classificações continuam no cache.

```bash
apontiq scan --repo dono/nome --since 60d --no-classify
```

Aqui o limite da API para o scan depois de 340 PRs:

```
Buscando PRs mergeados de dono/nome criados desde 2026-10-11…
  20 PRs lidos (mais antigo: 2026-12-04)
  …
  340 PRs lidos (mais antigo: 2026-11-02)
apontiq: O GitHub recusou a consulta por limite da API. 340 PRs de dono/nome já estão no cache. O limite volta às 15:42. Depois disso, rode o mesmo comando de novo: o scan continua de onde parou.
```

O mesmo comando, depois das 15:42:

```
Buscando PRs mergeados de dono/nome criados desde 2026-10-11…
  340 PRs da janela já estão no cache; o scan busca só o que mudou ou faltou.
  3 PRs lidos (mergeados ou atualizados desde o último scan)
  23 PRs lidos (mais antigo: 2026-10-30)
  …
```

Se um `scan --refresh` parar no limite, a mensagem diz como retomar. Depois de salvar uma página da nova leitura, rode de novo sem o `--refresh`: com ele, o scan recomeçaria do PR mais novo. Se parou antes de salvar qualquer página, rode de novo com o `--refresh`: sem ele, o scan retomaria do cache antigo e pularia a releitura.

## Página HTML {#pagina-html}

Com um arquivo do `--out` terminado em `.html` ou `.htm`, em maiúsculas ou minúsculas, o `scan` grava o relatório como uma página web, para mandar a quem não usa terminal: um colega, a gestão, quem escolhe os bots de review.

```bash
apontiq scan --since 90d --out diagnostico.html
```

```
Relatório gravado em diagnostico.html
```

A página tem as mesmas seções, tabelas, notas e links de PR do markdown, no mesmo [idioma](/pt-BR/comandos/#idioma). É um arquivo só, que não precisa de mais nada: o estilo vai dentro dele, e ele não carrega script, imagem, fonte nem nada da rede, então abrir a página não manda nada a lugar nenhum. Ela segue o tema claro ou escuro do sistema, e uma linha no fim diz que foi gerada pelo Apontiq, com um link para apontiq.com.

A página leva o review do repositório: links de PR, logins de bots, caminhos de arquivo e o texto das Regras do time. Antes de mandar, confira se a pessoa pode ver isso. O `--json` não combina com um arquivo `.html`: tire o `--json` para ter a página, ou dê outra extensão ao `--out` para ter o JSON.

## O que o relatório mostra

### Fechamento

É o estado de cada achado (thread de review) no merge, por tipo de revisor: bot, colega ou o próprio autor do PR (self-review).

| Estado | Como é detectado |
|---|---|
| Corrigido | O autor do PR ou o autor do commit responde citando um commit do PR (SHA ou link), ou o classificador lê numa resposta que a correção foi feita |
| Recusado | A resposta recusa ou adia, com motivo |
| Resolvido sem registro | Thread resolvida sem resposta com decisão |
| Alterado sem registro | O código da linha mudou (thread desatualizada) sem resposta com decisão |
| Ignorado | Nada disso: sem decisão, sem resolver e com o código intocado |

O SHA só fecha o achado quando vem de quem pode afirmar a correção ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)): o autor do PR ou o autor do commit citado (a conta do GitHub ligada ao e-mail do commit). O revisor escrevendo "ainda quebra em abc1234", um bot (mesmo um bot autor do PR, como o Dependabot) ou qualquer outra pessoa citando um commit não fecham nada: a resposta conta como uma resposta sem SHA, e o classificador decide. Quando o e-mail do commit não está ligado a nenhuma conta do GitHub, ou está ligado a uma conta que o GitHub não devolve mais (suspensa ou apagada), só o autor do PR fecha com aquele SHA. O mesmo vale para PRs lidos de um cache gravado antes dessa regra.

#### Sem classificador {#sem-classificador}

Sem veredito do classificador, nenhuma resposta vira Recusado, e o Corrigido só conta o SHA citado pelo autor. O `--no-classify` não faz chamada nova, mas reaproveita o cache: a thread classificada antes, com as mesmas respostas, mantém o veredito. Uma thread fica sem veredito quando nunca foi classificada (pelo `--no-classify` ou porque o lote dela falhou), ou quando recebeu resposta nova depois da classificação em cache e o scan não a classificou de novo: o tema do cache continua valendo, mas o veredito antigo não. Por isso o relatório não junta tudo em Ignorado:

- Uma linha no topo, logo abaixo do resumo, avisa que o Corrigido só conta o SHA citado. Quando só parte das threads ficou sem veredito, a linha diz quantas.
- A coluna Ignorado se divide em duas. **Sem resposta** é a thread em que nenhuma pessoa respondeu com decisão. **Com resposta, sem veredito** é a thread em que uma pessoa respondeu sem citar SHA, sem resolver a thread e sem mudar a linha: pode ter sido correção ou recusa, e só o classificador diria qual.
- Só resposta de pessoa conta. A resposta de um bot, seja o próprio revisor dizendo "Addressed in …" ou outro bot, deixa a thread em Sem resposta.
- O Placar dos revisores se divide do mesmo jeito. Ele se divide também quando só falta o veredito sobre as respostas de pessoas, numa entrada de cache anterior a esse veredito, e a legenda dele explica as duas colunas.

```bash
apontiq scan --repo dono/nome --no-classify
```

```
# Diagnóstico de review: dono/nome

PRs mergeados criados de 07/06/2026 a 07/12/2026.

| | |
|---|---|
| PRs | 80 (61 com threads de review) |
| Threads | 289 |
| Classificadas | 0 |

**Sem classificador:** o Corrigido só conta a resposta em que o autor do PR ou de um commit cita o SHA de um commit do PR. As outras respostas ficam sem veredito: sem o classificador, o relatório não sabe se foram correção ou recusa.

## Fechamento

Estado de cada achado no merge. **Sem resposta**: nenhuma resposta de pessoa com decisão, thread não resolvida e código intocado. **Com resposta, sem veredito**: uma pessoa respondeu sem citar SHA, a thread não foi resolvida e o código ficou intocado, mas falta o veredito do classificador para dizer se foi correção ou recusa. As duas colunas somam o estado `ignored`.

| Revisor | Threads | Corrigido | Recusado | Resolvido sem registro | Alterado sem registro | Sem resposta | Com resposta, sem veredito |
|---|---|---|---|---|---|---|---|
| Bot | 170 | 2,9% | 0% | 31% | 22% | 28% | 16% |
…
```

O estado no `--json` não muda: as duas colunas continuam sendo `ignored`. Cada contagem de fechamento (`closure`, `closureByKind` e o `closure` de cada linha do `reviewerScorecard`) ganha `repliedWithoutVerdict`, quantas das ignoradas tiveram resposta de pessoa sem veredito, e o relatório ganha `withoutVerdict`, quantas threads ficaram sem veredito. Quando toda thread tem os dois vereditos, o de todas as respostas e o só das respostas de pessoas, os dois números são 0, e o relatório fica como antes. Uma entrada de cache anterior ao veredito das pessoas só tem o primeiro: o `withoutVerdict` fica em 0, mas o Placar ainda pode se dividir. O fechamento do `status` e o portão não mudam: lá, uma resposta sem veredito continua pendente.

### Achados graves ignorados

São os temas de autorização/tenant, segredo ou dado sensível, quebra de contrato, corrida/lock, transação/efeito colateral, nil/caso de borda e validação de entrada. O relatório traz o link de cada PR onde algum deles foi ignorado.

### Placar dos revisores

Quanto cada revisor é ouvido, no histórico do próprio time. Cada bot tem uma linha, pelo login. As pessoas ficam em duas linhas, colegas e autor do PR, sem nome: o placar compara revisores, não avalia pessoas. As linhas vêm na ordem do número de achados.

```
## Placar dos revisores

Quanto cada revisor é ouvido. Cada bot tem uma linha, pelo login; as pessoas ficam em dois grupos, colegas e autor do PR, sem nome. Respostas de bots, do próprio revisor ou de outro, não contam como resposta de ninguém, por isso as fatias de um bot podem diferir da linha Bot do Fechamento.

**Resolvido, linha alterada**: thread resolvida e com a linha já mudada, provável correção. **Resolvido, sem mudança**: resolvida com a linha intacta, provável dispensa. **Mudou o código** soma corrigido, resolvido com a linha alterada e alterado sem registro: é um sinal, não prova, porque a linha pode ter mudado por outro motivo. **Tema grave**: fatia dos achados classificados que caiu em tema grave. **Graves ignorados**: fatia dos graves que chegou ao merge sem decisão. **Repete**: fatia dos achados classificados que repetem um achado aberto antes por outro revisor no mesmo PR (mesmo tema, mesmo arquivo, linhas a até 10 de distância). **Único**: fatia dos que nenhum outro revisor apontou no PR. O bot que aponta duas vezes o mesmo ponto não repete ninguém; entre pessoas, cada uma é um revisor, então o colega que repete outro colega conta.

| Revisor | Achados | PRs | Corrigido | Recusado | Resolvido, linha alterada | Resolvido, sem mudança | Alterado sem registro | Ignorado | Mudou o código | Tema grave | Graves ignorados | Repete | Único |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `coderabbitai[bot]` | 120 | 48 | 10% | 5% | 18% | 15% | 25% | 27% | 53% | 22% | 35% | 3,3% | 81% |
| Colegas | 96 | 40 | 43% | 11% | 9,4% | 5,2% | 18% | 14% | 70% | 16% | 13% | 9,4% | 72% |
| `copilot-pull-request-reviewer[bot]` | 50 | 31 | 4% | 0% | 6% | 28% | 18% | 44% | 28% | 14% | 71% | 38% | 44% |
| Autor do PR (self-review) | 23 | 15 | 26% | 4,3% | 8,7% | 4,3% | 39% | 17% | 74% | 13% | 33% | 4,3% | 87% |
```

- **Achados e PRs.** Achados conta as threads que o revisor abriu, e PRs, os PRs mergeados em que ele abriu pelo menos uma.
- **Fatias do fechamento.** Somam 100% por linha: corrigido, recusado, as duas metades do resolvido sem registro, alterado sem registro e ignorado. Sem classificador, o ignorado vira sem resposta e com resposta, sem veredito (veja [Sem classificador](#sem-classificador)). **Mudou o código** soma corrigido, resolvido com a linha alterada e alterado sem registro. É um sinal, não prova: a linha pode ter mudado por outro motivo.
- **Resolvido, dividido em dois.** *Resolvido, linha alterada* é a thread resolvida que também está desatualizada: provável correção. *Resolvido, sem mudança* é a thread resolvida com a linha intacta: provável dispensa. É o sinal mecânico mais forte de ruído de um bot. Quando uma pessoa respondeu, decidem antes o commit citado e depois o veredito do classificador: um `accepted` ou uma `refused` levam a thread para corrigido ou recusado.
- **Resposta de bot não conta.** A resposta escrita por um bot, o próprio revisor ou outro, não é resposta de ninguém: a thread que só bots responderam fica com as flags resolvida e desatualizada. O veredito que o placar lê também deixa os bots de fora: o classificador dá um segundo veredito, só sobre as respostas de pessoas, então um "vou verificar" de uma pessoa seguido de um "Corrigido." de um bot não é correção. Por isso as fatias de um bot podem diferir da linha Bot do fechamento, que ainda lê as respostas de bot pelo veredito sobre todas as respostas. A thread com resposta de bot e de pessoa, classificada antes desse segundo veredito existir, é classificada de novo uma vez na próxima execução; com `--no-classify`, decidem as flags.
- **Com classificador.** *Tema grave* é a fatia dos achados classificados do revisor que caiu em tema grave, e *Graves ignorados*, a fatia desses que chegou ao merge sem decisão. O `--no-classify` não chama o classificador, mas ainda lê os temas que uma execução anterior deixou no cache, então essas colunas, e as duas de repetição, aparecem sempre que algum achado tem tema. Sem nenhum achado classificado, elas somem, e uma linha abaixo da tabela diz que dependem do classificador.
- **Repetição entre revisores.** *Repete* é a fatia dos achados classificados do revisor que repetem um achado aberto antes por outro revisor no mesmo PR. *Único* é a fatia dos que nenhum outro revisor apontou no PR. Dois achados apontam a mesma coisa pela [regra de duplicata](/pt-BR/comandos/status#duplicatas) do `status`: mesmo tema, mesmo arquivo e linhas a até 10 de distância, em cadeia (a perto de b e b perto de c juntam os três); a thread desatualizada conta pela linha em que foi aberta. Quem veio antes se decide pela hora do comentário de abertura: num PR em que o CodeRabbit aponta a linha 10 e o Copilot, depois, a linha 12 com o mesmo tema, o achado do Copilot repete e o do CodeRabbit não. Nenhum dos dois é único. Duas duplicatas de revisores diferentes abertas no mesmo instante empatam: nenhuma veio antes, então nenhuma conta em *Repete* nem em *Único*. Por isso as duas colunas não somam 100%: o resto são os achados que o revisor abriu primeiro e outro repetiu depois, e os empates.
- **Quem conta como outro revisor.** Cada bot, pelo login, e cada pessoa, pelo login, mesmo que as pessoas só apareçam nos grupos colegas e autor do PR. O bot que aponta duas vezes o mesmo ponto não repete ninguém. O colega que repete outro colega conta na linha Colegas: duas pessoas dizendo a mesma coisa é a repetição que a coluna mede, e a linha continua sem nome.

No `--json`, o campo `reviewerScorecard` traz uma entrada por linha, com contagens em vez de fatias: `reviewer` (o login do bot, ou `null` nos grupos de pessoas), `kind` (`bot`, `peer` ou `self`), `findings`, `prs`, `closure` (a contagem por estado, sem as respostas de bots, `total` e `repliedWithoutVerdict`), `resolvedChangedLine`, `resolvedUnchanged`, `changedCode`, `classified`, `severe`, `severeIgnored`, `repeats` e `unique`. Os dois últimos contam achados classificados, então, como o `severe`, ficam em 0 só quando não há achado classificado, nem no cache: com `--no-classify`, contam os temas que uma execução anterior deixou no cache.

### Placar por autor do PR {#placar-por-autor}

Com agentes escrevendo PRs, um revisor de IA revisa cada vez mais o código de outro agente, muitas vezes do mesmo fornecedor. Esta seção divide o Placar por quem escreveu o PR. Assim dá para ver se um bot é tão ouvido nos PRs de agente quanto nos de pessoas, e como o revisor de um fornecedor se sai nos PRs do próprio agente.

```markdown
## Placar por autor do PR

…

PRs na janela: 80 de pessoas, 25 com agente (claude 18, copilot 7), 12 de automação.

| Revisor | Achados em PRs de pessoas | Mudou o código | Achados em PRs de agente | Mudou o código | Mesmo produto | Mudou o código |
|---|---|---|---|---|---|---|
| `coderabbitai[bot]` | 90 | 55% | 30 | 47% | — | — |
| Colegas | 70 | 72% | 26 | 65% | — | — |
| `claude[bot]` | 10 | 60% | 22 | 41% | 15 | 33% |
```

- **O que faz um PR ser de agente.** O autor é o bot de um agente (`copilot-swe-agent` para o agente do Copilot, `claude` para o Claude), ou um commit lido pelo `scan` credita um agente: um `Co-Authored-By` com `noreply@anthropic.com` ou uma linha "Generated with [Claude Code]", ou um co-autor com o endereço `…+Copilot@users.noreply.github.com` do Copilot. Os PRs de outros bots (Dependabot, Renovate) contam como automação e ficam fora da tabela. O resto é de pessoas. Um agente só entra na lista com fonte oficial ou com os dados do próprio GitHub.
- **Uma estimativa, de sinais declarados.** O squash guarda só o commit final, e qualquer pessoa pode apagar um trailer, então alguns PRs contados como de pessoas foram escritos com agente. Os sinais também não são verificados: um trailer escrito à mão conta como de agente. As duas coisas fazem da divisão uma estimativa.
- **Mesmo produto.** Para um bot revisor feito pelo fornecedor de um agente (`claude[bot]` para o Claude, `copilot-pull-request-reviewer[bot]` para o Copilot), os achados nos PRs escritos pelo agente desse mesmo fornecedor, e quantos mudaram o código. Um PR com sinais de dois agentes conta para os dois, aqui e na contagem por produto. Os outros revisores mostram `—`.
- **Mudou o código.** Como o Placar conta: corrigido, resolvido com a linha alterada e alterado sem registro, sem as respostas de bots.
- **O que é lido.** O `scan` pede ao GitHub a mensagem dos últimos 100 commits de cada PR, os mesmos commits que ele já lê, o que não custa ponto a mais de rate limit, e guarda no cache só as linhas de co-autor e de "Generated with", nunca o resto da mensagem. Um PR lido por uma versão anterior não tem nada disso e fica fora do corte: uma linha diz quantos são, e o `apontiq scan --refresh` os lê de novo.
- **Sem nomes.** As linhas são as do Placar: bots pelo login e pessoas em grupo. O autor do PR nunca aparece.

No `--json`, o `byPrAuthor` traz `pullRequests` (`person`, `agent` e `automation`), `withoutAuthorKind`, `agentProducts` (`product` e `pullRequests`) e `rows`: `reviewer`, `kind`, `product`, e `person`, `agent` e `sameProduct` (`null` para um revisor sem produto), cada um com `findings`, `prs`, `changedCode` e `percent`.

### Custo por achado que mudou o código {#custo-dos-bots}

Cada fornecedor de bot mostra a própria taxa de acatamento, e o review de IA passou a ser cobrado por uso. Esta seção compara os bots do Placar pelo custo de um achado que o time de fato usou, com o preço que o time paga, que o Apontiq não tem como saber.

```markdown
## Custo por achado que mudou o código

…

| Bot | PRs revisados | Achados por PR | Mudou o código | Preço | Custo na janela | Custo por achado que mudou o código |
|---|---|---|---|---|---|---|
| `coderabbitai[bot]` | 48 | 2,5 | 64 (53%) | 30 por mês | 177,41 (5,9 meses) | 2,77 |
| `copilot-pull-request-reviewer[bot]` | 31 | 1,6 | 14 (28%) | 1,18 por PR | 36,58 | 2,61 |
```

- **Uma revisão é um PR.** *PRs revisados* conta os PRs mergeados em que o bot abriu pelo menos um achado, o mesmo *PRs* do Placar. Cada fornecedor conta revisões de um jeito (uma por push, uma por pedido), e lê-las custaria ao `scan` mais da cota da API do GitHub.
- **O que mudou o código.** O mesmo *Mudou o código* do Placar: corrigido, resolvido com a linha alterada e alterado sem registro, sem as respostas de bots.
- **O preço vem do time.** O `costs` do [`.apontiq.json`](/pt-BR/guia/configuracao) recebe, para cada login de bot, `{ "perPullRequest": <número> }` ou `{ "perMonth": <número> }`. Não há tabela de preços embutida: os preços mudam rápido demais e dependem do contrato. Os números saem na unidade em que o preço foi escrito, sem moeda.
- **Preço mensal.** Conta do primeiro achado do bot na janela até o fim da janela, para não cobrar os meses em que o bot ainda não estava ligado.
- **Sem preço.** A linha do bot mantém as contagens e mostra `—` nas colunas de preço. Sem nenhum `costs`, uma linha diz como informar. Um login de `costs` que não casa com nenhum bot da janela aparece na seção, para pegar um erro de digitação, mesmo quando nenhum bot abriu achado.
- **Nenhum achado mudou o código.** O custo aparece, e o custo por achado fica `—`.

No `--json`, o `botCosts` traz `configured`, `unmatched` (os logins de `costs` que não casam com nenhum bot) e `entries`: `bot`, `prs`, `findings`, `findingsPerPr`, `changedCode`, `changedCodePercent`, `price` (como no `costs`, ou `null`), `months` (só com preço mensal), `cost` e `costPerChangedCode` (`null` sem preço ou sem achado que mudou o código).

### Ruído dos bots por caminho {#ruido-dos-bots}

Onde um bot aponta sempre o mesmo tema no mesmo caminho e o time descarta quase todos os achados, o relatório sugere uma instrução para a configuração do próprio bot. É o contrário do [`apontiq rules`](/pt-BR/comandos/rules), que reforça o que o time corrige.

```markdown
## Ruído dos bots por caminho

…

### `coderabbitai[bot]`: `naming-style` em `app/models/`

O time descartou 9 de 10 achados (o código mudou em 1).

Para o CodeRabbit com `version: 3`, em `.coderabbit/instructions/apontiq-app-models-naming-style.md`. Com um `.coderabbit.yaml` mais antigo, o mesmo texto vai em `reviews.path_instructions`, com o glob em `path` e o texto em `instructions`:

---
id: apontiq-app-models-naming-style
paths:
  - "app/models/**"
---
Em `app/models/**`, o time descartou 9 de 10 comentários sobre nome, estilo, legibilidade, código morto no histórico de review de 08/09/2026 a 07/12/2026. Aponte este tipo de problema aqui só quando for um defeito, não uma preferência, e continue apontando qualquer coisa sobre segurança, segredos ou dados de clientes.
```

- **O corte.** Um bot, um caminho (cortado em 3 diretórios, como no review previsto) e um tema, com pelo menos 5 achados na janela e no máximo 20% deles mudando o código, contados como o `Mudou o código` do Placar: corrigido, resolvido com a linha alterada ou alterado sem registro. O resto (recusado, resolvido com a linha intacta, ignorado) é descartado. Os mais descartados vêm primeiro, até 10.
- **Nunca um tema grave.** Um tema grave, da taxonomia ou do `check.severeThemes`, nunca aparece, por mais que seja descartado: o Apontiq não sugere calá-lo. Também ficam de fora o tema `other`, os arquivos na raiz do repositório e os caminhos com um caractere que não cabe num glob.
- **Onde vai a instrução.** Para o CodeRabbit, um documento em `.coderabbit/instructions/` com o glob em `paths` (configuração `version: 3`), e a chave da configuração mais antiga. Para o code review do Copilot, um arquivo em `.github/instructions/` com `applyTo` e `excludeAgent: "cloud-agent"`, para o agente de código do Copilot não lê-lo. Para outro bot, a instrução e o glob, para pôr onde esse bot lê a configuração.
- **Estreitar, nunca calar.** A instrução pede ao bot que aponte o tema naquele caminho só quando for um defeito, e que continue apontando qualquer coisa sobre segurança, segredos ou dados de clientes, porque a descrição de um tema pode citar algo sério (um teste com dado real de cliente, em `wrong-test-setup`).
- **Só sugestão.** A instrução leva só texto do Apontiq: o glob, a descrição do tema e as contagens, nunca um comentário de review. O `scan` não a grava em lugar nenhum: mudar o que um bot revisa é decisão do time, e o `.github/` é caminho sensível.
- **Precisa dos temas.** Sem o classificador, e sem tema no cache, a seção diz isso numa linha. Com temas e nada acima do corte, também diz. Ela só aparece quando algum bot abriu achado.

No `--json`, `botNoise` traz `entries` (`bot`, `prefix`, `glob`, `name`, a base do nome do arquivo sugerido, `theme`, `findings`, `discarded` e `accepted`) e `omitted`. O texto da instrução não vai no `--json`, porque muda com o idioma da CLI.

### Onde só as pessoas apontam {#so-pessoas}

Por caminho, quanto do que os colegas pegam nenhum bot pegou. Ajuda a decidir onde o review de uma pessoa ainda compensa e onde os bots já cobrem.

```markdown
## Onde só as pessoas apontam

…

| Caminho | Achados de colegas que mudaram o código | Só pessoas | Graves | Repetiu um bot |
|---|---|---|---|---|
| `app/billing/` | 5 | 4 (80%) | 1 | 2 |
```

- **Achados de colegas que mudaram o código:** os achados de colegas no caminho (cortado em 3 diretórios, como no review previsto) que mudaram o código, contados como o `Mudou o código` do Placar.
- **Só pessoas:** desses, os que não têm bot no mesmo grupo de duplicatas do PR (mesmo tema, mesmo arquivo, linhas a até 10 de distância, como no `status`). Só as threads com tema entram na comparação: um achado de bot que o classificador deixou sem tema não conta como cobertura, então, com threads ainda sem tema, a coluna pode contar um achado que um bot apontou. **Graves** conta os temas graves entre eles, com o `check.severeThemes`.
- **Repetiu um bot:** os achados de colegas, com qualquer fechamento, que vieram depois do de um bot no mesmo ponto.
- **O corte:** pelo menos 3 achados que só pessoas apontaram, os maiores primeiro, até 10. Ficam de fora o tema `other` e os arquivos na raiz do repositório.
- **Só colegas, nunca por nome.** O autor do PR comentando o próprio PR não conta. Sem o classificador, a seção diz que precisa dos temas. Sem colegas, ela não aparece.

No `--json`, `peopleOnly` traz `entries` (`prefix`, `peerChangedCode`, `peopleOnly`, `peopleOnlySevere`, `repeatedBot` e `percent`, a fatia de `peopleOnly` em `peerChangedCode`) e `omitted`.

### Temas

O tema de cada achado vem de uma taxonomia de 26 temas (`src/domain/taxonomy.ts`). O que não se encaixa vira um rótulo novo sugerido.

### PRs grandes

O `scan` lê, de cada PR, as primeiras 100 threads, os primeiros 20 comentários de cada thread e os últimos 100 commits. Quando um PR tem mais que isso, o relatório avisa logo abaixo do resumo: "N PRs tinham mais threads, comentários ou commits do que o scan lê". Nesses PRs, um "Corrigido em `<sha>`" ou "Fixed in `<sha>`" além do corte não é visto. O `status`, o `resolve` e o `reply` leem o PR inteiro.

### Review previsto por caminho

Lista os temas que aparecem pelo menos 2× mais num diretório do que no repositório todo, por exemplo "em `db/migrate`, 64% das threads são sobre migration". O caminho precisa de pelo menos 10 threads, e o tema de pelo menos 3. É a base do `apontiq preflight`.

## Regras do time

A seção mostra as regras que o time escreveu para os agentes e se o tema delas caiu no review depois. Vem depois do review previsto, e só aparece completa quando o scan roda dentro de um clone local do repositório analisado (o remote `origin` precisa ser o mesmo do `--repo`). Fora do clone, a seção diz que precisa dele, e o resto do relatório sai igual. No `--json`, o `teamRules` fica `{ "available": false, "reason": "no-local-clone", "repo": "dono/nome" }`; quando o git não consegue ler o histórico, o `reason` é `git-history-unreadable`, com `root` e `error`.

A mesma regra escrita em dois arquivos (AGENTS.md e CLAUDE.md) conta como duas regras, cada uma com a própria data de entrada e de remoção: apagá-la de um arquivo não a remove do outro. O histórico é lido com prefixos `a/` e `b/` fixos, então o `diff.noprefix` da configuração do dev não atrapalha.

```
## Regras do time

Regras adicionadas ao CLAUDE.md, ao AGENTS.md, às skills e a `.claude/rules/`, lidas do histórico git: 48 regras (6 removidas depois), 31 ligadas a um tema.

- AGENTS.md removido em 30/09/2026: 5 regras

- A regra "Comentário não afirma fato de outro arquivo sem spec." entrou em 21/08/2026 (CLAUDE.md, 3f2a9c1); o tema unverified-comment-claim passou de 1% (3 de 290 threads) para 3,4% (10 de 294), em 60 dias antes e depois.
- A regra "Agrupe as cargas nos resolvers." entrou em 02/09/2026 (.claude/rules/graphql.md, 8d1e0b4); contando só as threads em `app/graphql/**`, o tema n-plus-1 passou de 12% (5 de 41 threads) para 4,5% (2 de 44), em 60 dias antes e depois.
```

- **De onde vêm as regras.** Do histórico git do `CLAUDE.md`, do `AGENTS.md` (na raiz ou em subpastas), das skills em `.claude/skills/**/SKILL.md` e das regras por área em `.claude/rules/**/*.md`. O front matter de um arquivo (o bloco que abre com `---` na primeira linha e fecha no `---` seguinte, onde o `.claude/rules/` guarda o `paths`) não é lido como regra. O Claude Code usa o `paths` para decidir quando carregar o arquivo, e o Apontiq também o lê, como ele estava no commit que adicionou cada regra, para medir o efeito (veja **Efeito**). O [`preflight`](/pt-BR/comandos/preflight) continua casando a regra com o diff pelos caminhos citados no texto. Cada bullet, item numerado ou parágrafo que um commit adiciona ou edita vira uma regra, com a data e o SHA curto do commit. Títulos, blocos de código, tabelas, links soltos, chaves de front matter e linhas curtas ficam de fora, assim como o que não é regra: uma introdução que termina em dois-pontos ("Na pasta do serviço de cobrança:"), um caminho sozinho (`src/billing/invoice.ts`) e um comando sozinho (`npm test`, ou uma linha que começa com `npm`, `npx`, `pnpm`, `yarn`, `just`, `make`, `cargo`, `go`, `bundle`, `rails`, `python`, `pip`, `uv` ou `git`). "Rode `npm test` antes de abrir PR" continua sendo uma regra. Uma regra editada conta como regra nova na data da edição, e a versão anterior fica marcada como removida.
- **Tema da regra.** Uma chamada estruturada ao mesmo classificador do scan (`claude -p` ou `codex exec`, com o mesmo modelo), separada da classificação das threads e em lotes de 40 regras (com uma linha de progresso por lote, como nas threads), liga cada regra a um tema da taxonomia, a um rótulo novo (`other`) ou a nenhum (`nenhum`, para descrições de comando e contexto). O resultado fica no cache, pelo hash do texto da regra e pela versão da taxonomia: a segunda execução não reclassifica regras iguais. Só vão ao classificador as regras que estiveram em vigor em algum momento da janela do scan (adicionadas antes do fim dela e não removidas antes do começo): num histórico longo, as removidas há meses não custam chamada nem entram no cálculo de efeito. Com `--no-classify`, só aparece o que já estava no cache.
- **Efeito.** Para cada regra com tema, compara a fatia do tema entre as threads classificadas nos 60 dias antes e nos 60 dias depois da data da regra. As duas janelas encolhem juntas para caber no período do scan, então têm sempre o mesmo tamanho. Só entram no markdown as regras com **pelo menos 20 threads classificadas em cada janela**; as outras ficam no `--json`. A diferença não prova que a regra causou a mudança.
- **Regras com `paths`.** Uma regra de um arquivo de `.claude/rules/` com `paths` só é carregada para os arquivos que casam com ele. Por isso, o efeito dela conta só as threads classificadas cujo arquivo casa com algum dos globs, nas duas janelas. Os globs seguem a sintaxe do Claude Code: `**` atravessa pastas, `*` e `?` ficam dentro de uma, e `{a,b}` escolhe uma das opções. Assim, uma regra de uma pasta é medida naquela pasta, sem se diluir no repositório inteiro. O markdown mostra os globs ao lado da regra. Numa pasta com pouco review, a regra pode não chegar às 20 threads por janela e fica só no `--json`.

Quando nenhuma regra tem threads suficientes, a seção diz isso: "_Nenhuma regra com dados suficientes: cada janela precisa de pelo menos 20 threads classificadas._". Quando um commit apaga um arquivo de regras inteiro (detectado no histórico, não por heurística), as remoções dele aparecem agrupadas numa linha "AGENTS.md removido em 30/09/2026: 5 regras", em vez de só engrossar a contagem de removidas. No `--json`, o campo `teamRules` traz `deletedFiles` (`file`, `removedAt`, `rules`), `unclassifiedInWindow` e todas as regras, com `file`, `sha`, `addedAt`, `removedAt`, `fileDeleted`, `paths` (os globs do front matter, vazio quando a regra não tem), `theme`, `newLabel` e `effect` (`windowDays`, `before` e `after` com `threads`, `themeThreads` e `share`).

## Mudanças na configuração dos bots {#configuracao-dos-bots}

A seção de [ruído dos bots](#ruido-dos-bots) sugere uma instrução para um bot que o time quase sempre descarta num caminho. Esta seção fecha o ciclo: depois que o time faz o commit de uma instrução de review, o bot parou de apontar ali o que o time descarta? Ela vem depois das Regras do time e, como elas, pede que o scan rode dentro de um clone local do repositório analisado.

```
## Mudanças na configuração dos bots

…

- `.coderabbit/instructions/apontiq-app-models-naming-style.md` criado em 01/10/2026 (1a2b3c4), para o `coderabbitai[bot]` em `app/models/**`: 24 achados antes, 92% descartados; 6 depois, 50% descartados, em 60 dias antes e depois.
- `.github/instructions/review.instructions.md` alterado em 01/11/2026 (5d6e7f8), para o `copilot-pull-request-reviewer[bot]` em `lib/**`, `spec/**`: poucos achados antes para medir (3, mínimo 5).
```

- **Quais arquivos.** Os dois formatos que a seção de ruído dos bots sugere, lidos do histórico git, sem rede e sem modelo:
  - os `.coderabbit/instructions/**/*.md` do CodeRabbit, com os globs do `paths` no front matter;
  - os `.github/instructions/**/*.instructions.md` do review do Copilot, com os globs do `applyTo`. Um arquivo com `excludeAgent: "code-review"` fica de fora, porque o review do Copilot não o lê.

  Um arquivo sem globs também fica de fora. A configuração no `.coderabbit.yaml` (`reviews.path_instructions`) e nos painéis dos fornecedores fica fora desta primeira versão.
- **Quais mudanças.** O histórico é lido pelos primeiros pais da branch atual, então cada mudança parte do estado que o pai dela tinha, e um merge conta no dia em que entra. Cada commit da janela do scan que cria uma instrução (`created`), a edita (`changed`) ou a apaga ou faz deixar de valer (`removed`). Na criação, o efeito conta os arquivos dos globs novos; na remoção, os dos antigos; na mudança, os dos dois.
- **Efeito.** Os achados do bot nos arquivos que os globs cobrem, nos 60 dias antes e nos 60 dias depois do commit, e a parcela que o time descartou: o código não mudou, como o *Mudou o código* do Placar conta. As duas janelas encolhem juntas para caber no período do scan, como nas Regras do time. O efeito aparece com **pelo menos 5 achados na janela de antes**, o corte do ruído dos bots. Depois não há mínimo: um bot que parou de apontar ali é justamente o sinal de que a mudança funcionou.
- **Não é prova.** A diferença não prova que a mudança a causou: o código dos globs também pode ter mudado.

Fora de um clone, a seção diz como lê-la, como nas Regras do time. Num clone raso, como o que o `actions/checkout` faz por padrão, o commit mais antigo mostra toda instrução como criada, então a seção pede `git fetch --unshallow` em vez de medir. No `--json`, o `botConfig` traz `windowDays`, `minFindings` e `changes`: `file`, `bot`, `sha`, `at`, `change` (`created`, `changed` ou `removed`), `globs` e `effect` (`windowDays`, `enoughData`, e `before` e `after`, cada um com `findings`, `discarded` e `percent`, a parcela descartada).

## Medição do preflight

A última seção mede o `apontiq preflight`: os temas previstos ainda caem no review?

```
## Preflight

7 de 120 PRs mergeados passaram por preflight: [#812](https://github.com/dono/nome/pull/812), [#809](https://github.com/dono/nome/pull/809), …

**Previstos que caíram:** 3 de 11 temas previstos (27%) apareceram no review mesmo assim.

| Tema | Caminhos | Com preflight | Sem preflight (linha de base) | |
|---|---|---|---|---|
| schema-migration | `db/migrate` | 1 de 5 PRs (20%) | 14 de 22 PRs (64%) | |
| tenant-authorization | `app/graphql/mutations` | 2 de 4 PRs (50%) | 9 de 17 PRs (53%) | poucos dados |
```

O scan lê as execuções registradas em `preflight-runs.json` no cache e liga cada PR mergeado da janela à execução mais recente antes do merge, pela branch de origem do PR ou por um head SHA que seja um dos commits do PR (o nome da branch sobrevive a um rebase; o SHA, a uma branch renomeada). Para esses PRs, compara os temas previstos com os temas das threads classificadas que o PR recebeu.

- **Previstos que caíram.** Quantos dos temas previstos apareceram no review mesmo assim, somando os PRs com preflight.
- **Por tema previsto.** Em quantos PRs com preflight o tema ainda apareceu numa thread dos caminhos previstos, contra a linha de base: os PRs sem preflight que receberam threads classificadas nesses mesmos caminhos, e em quantos deles o tema apareceu. Toda porcentagem vem com a contagem ao lado. Como o scan não lê os arquivos dos PRs, a linha de base só enxerga PRs que receberam alguma thread no caminho.
- **Poucos dados.** Com menos de 5 PRs de algum lado, a linha leva "poucos dados"; com menos de 5 PRs com preflight no total, a seção avisa que ainda não dá para concluir.

Sem nenhuma execução registrada, a seção é uma linha só, dizendo para rodar o `apontiq preflight` antes de abrir os PRs. Com execuções mas nenhum PR mergeado casado, ela diz isso em vez de mostrar números vazios. No `--json`, o campo `preflight` traz `runs`, `pullRequests`, `withPreflight` (por PR: `number`, `url`, `runAt`, `predicted`, `received`, `hits`), `predicted`, `hits`, `themes` (por tema: `theme`, `prefixes`, `withPreflight` e `baseline` com `prs` e `appeared`, e `enoughData`) e `minSample`.
