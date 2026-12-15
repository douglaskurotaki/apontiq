# A Action deixa de fora uma chave de topo nova, e o `check` continua estrito

O `.apontiq.json` ganha chaves a cada versão, como `costs` (#242) e `check.silentGraveResolve` (#240). Quem fixa a Action numa versão (`uses: douglaskurotaki/apontiq@v0.4.0`) e põe uma chave nova no arquivo da branch base quebrava o portão. A Action antiga parava na chave de topo desconhecida antes do `status --post`, mesmo numa que o portão nem lê. O commit ficava sem `apontiq/fechamento`, e a proteção de branch esperava. Já a subchave desconhecida de `check` passava calada. Uma Action antiga com `check.silentGraveResolve: "pendente"` publicava `success` onde o time tinha pedido `failure`.

A decisão vem da issue #250. A publicação de `failure` com a configuração inválida vem da #255.

- **Na Action, uma chave de topo desconhecida fica de fora.** A Action tira a chave do arquivo antes de entregá-lo ao `status`, valida o resto e publica. Para cada execução, ela escreve uma anotação `::warning::` com as chaves e a versão. A descrição do `apontiq/fechamento` não muda, porque tem limite de 140 caracteres e já carrega as contagens.
- **Uma subchave desconhecida de `check` é erro, na Action e na CLI.** O portão não sabe cumprir uma regra que não conhece, então falha fechado, como com um valor inválido.
- **Uma configuração inválida publica `failure`.** Além de falhar o job, a Action publica `failure` no commit de cabeça atual do PR, com a causa na descrição. Sem publicar, um `success` anterior continuaria valendo no commit, porque o check obrigatório é o `apontiq/fechamento`, não o job.
  - **O que conta como inválido:** o arquivo que a API devolve e o Apontiq não aceita. Um erro de API ao ler o arquivo só falha o job: com a API fora, a publicação provavelmente falharia também.
  - **PR de fork:** nada é publicado, como numa execução com a configuração válida, porque o token do evento é somente leitura. Numa chamada manual, sem evento de PR, a Action publica com a configuração válida ou inválida.
  - **PR que não está aberto:** nada é publicado, como no `status --post`.
  - **Reexecução de um evento antigo:** ela lê a configuração atual, como qualquer execução ([ADR-0019](0019-action-le-a-ponta-da-branch-base.md)), então o erro vale para o PR de agora.
  - **Outro PR aberto no mesmo commit:** recebe o mesmo `failure`, porque o status é do commit ([ADR-0014](0014-portao-falha-com-outro-pr-no-mesmo-commit.md)).
- **Uma opção nova que muda o portão entra dentro de `check`, nunca no topo.** É o que faz a regra de cima valer para as versões que ainda vão sair. O `graveThemes`, que também muda o portão, já existia antes desta regra.
- **A CLI local continua estrita no topo.** Ali, o erro de digitação aparece para quem está editando o arquivo.
- **As subchaves de `classifier`, `preflight` e `run` continuam ignoradas** quando desconhecidas, como antes.

A regra só protege a partir desta versão: a Action anterior continua parando numa chave de topo nova.

## Considered Options

- **Aviso para qualquer chave desconhecida, inclusive dentro de `check`:** o portão de uma versão antiga ficaria mais frouxo do que o time pediu, sem que ninguém visse além de uma linha no log.
- **Falhar o job sem publicar, com a configuração inválida:** o portão dependeria de o time marcar também o job como obrigatório, o que os docs não pedem.
- **Erro para qualquer chave desconhecida, como antes:** cada chave nova exigiria atualizar a Action no mesmo commit em que o arquivo muda, e um `success` antigo poderia continuar valendo enquanto isso.
- **Um campo de versão mínima no arquivo:** pediria manutenção a mais do time e não diria qual chave falta.
