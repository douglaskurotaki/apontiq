# A Action lê a configuração na ponta da branch base

A Action lia o `.apontiq.json` no commit da base que o GitHub guarda no PR (`pull_request.base.sha`). Esse commit só muda quando a branch do PR recebe a base ou quando a base do PR é trocada. Um push comum e um review não o atualizam. Um PR já aberto rodava o portão com a regra antiga: uma regra mais dura não valia para ele, e o `failure` de uma configuração inválida continuava depois do conserto, até alguém trazer a base para a branch.

A decisão vem da issue #261.

- **A Action lê na ponta atual da branch base do PR.** Ela pergunta à API qual é a base do PR agora, resolve a branch para um commit e lê o arquivo nesse commit, que aparece no log. Continua sendo a branch base, nunca o código do PR.
- **Uma reexecução usa a regra de agora.** O mesmo evento pode dar outro resultado se a configuração ou a base do PR mudou. É o que um portão precisa: o status vale para o próximo merge, não para o dia do evento.
- **Uma branch base que não existe falha o job, sem publicar.** O 404 do arquivo quer dizer "sem arquivo, valem os padrões", e uma branch apagada não pode afrouxar o portão. Por isso a branch é resolvida antes, numa chamada separada. Não há o que proteger: quando a base de um PR é apagada, o GitHub fecha o PR ou o aponta para outra base.

Consequências:

- **A configuração pode ser mais nova do que a Action.** Uma reexecução roda o workflow do evento original, e um review logo depois de a base mudar também pode rodar o antigo. Uma Action antiga que encontra uma chave nova segue o [ADR-0018](0018-action-aceita-chave-nova-fora-do-check.md): avisa no topo e publica `failure` dentro de `check`. Um push na branch do PR roda o workflow atualizado.
- **Trocar a base do PR roda a Action (#267).** O workflow escuta o `edited`, e a execução lê a configuração da base nova. Até ela publicar, o commit fica com o status da base anterior.
- **Mudar a configuração não roda nada.** Um PR aberto fica com o status anterior até a próxima execução dele.
- **São duas chamadas a mais à API por execução**, com as permissões que o workflow já tinha (`pull-requests: read` e `contents: read`).

## Considered Options

- **Continuar no commit do PR e documentar:** cada mudança de regra pediria trazer a base para todos os PRs abertos, e ninguém veria qual PR ficou para trás.
- **Ler com `?ref=<branch>`, numa chamada só:** o 404 de uma branch apagada seria igual ao de um arquivo que não existe, e o log não teria o commit lido.
- **Usar a branch base que está no evento:** pouparia uma chamada, mas a reexecução de um evento anterior à troca de base leria a branch errada.
