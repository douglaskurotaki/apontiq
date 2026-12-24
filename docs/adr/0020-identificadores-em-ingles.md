# Os identificadores ficam em inglês

O [ADR-0011](0011-idioma-da-cli.md) levou o texto da CLI para o inglês e deixou em português o que é identificador: os estados, os slugs de tema, o `apontiq/fechamento` e as chaves e os valores do `.apontiq.json`. Trocá-los quebraria quem já os usava. O resultado era uma CLI em inglês que pede `"silentGraveResolve": "pendente"`, um check chamado `apontiq/fechamento` na página do PR e um glossário no site só para ler a saída.

A 1.0 promete não mudar esses nomes (#278). Depois dela, a troca custaria uma versão 2. Antes dela, o custo é baixo: em 2026-12-24, a busca de código do GitHub não achou nenhum uso público da Action, do `.apontiq.json` ou do `apontiq/fechamento` fora deste repositório.

A decisão, na #285:

- **Todo identificador fica em inglês, nos dois idiomas da CLI:** estados, vereditos, tipo de autor do PR, níveis de severidade, slugs de tema, chaves do `--json`, chaves e valores do `.apontiq.json` e o contexto do commit status, que passa a ser `apontiq/closure`. A tabela completa está na página de configuração do site. No código, `grave` vira `severe`.
- **O texto em pt-BR não muda.** "Pendente", "grave" e "fechamento" continuam sendo os termos do `GLOSSARY.md` e o que a CLI mostra em pt-BR.
- **Sem nome alternativo.** O nome antigo não é aceito ao lado do novo, porque a 1.0 congelaria os dois.
- **Um nome antigo do `.apontiq.json` é erro, e uma mensagem só lista todas as trocas.** Isso vale também para o `graveThemes`, que ficava no topo. Pela regra do [ADR-0018](0018-action-aceita-chave-nova-fora-do-check.md), a Action deixaria de fora essa chave, com um aviso, e o portão perderia temas graves sem ninguém ver.
- **O `graveThemes` vira `check.severeThemes`.** Ele muda o portão, e o ADR-0018 já dizia que uma opção assim fica dentro de `check`. Um `severeThemes` no topo também é erro.
- **O `check.mode` sai** (#280). Ele nunca teve efeito: o bloqueio vem da proteção de branch. Os valores dele também eram em português, e todo arquivo criado pelo `init` já precisa mudar nesta versão.
- **O `--json` fica igual nos dois idiomas, agora em inglês.** Isso inclui a `description` de cada tema previsto no `preflight` e o `label` da severidade, que o ADR-0011 mantinha em pt-BR. A `schemaVersion` do `status` e do `resolve` vai para 3.
- **O prompt do classificador continua em português**, com os slugs e os vereditos novos. Ele pede o rótulo novo em inglês. A `TAXONOMY_VERSION` vai para 2, e o cache é classificado de novo uma vez. As execuções do `preflight` gravadas com slugs antigos ficam fora da medição.

Este ADR substitui, no ADR-0011, a lista do que fica em português. O resto dele continua valendo. Os ADRs e as entradas do CHANGELOG anteriores mantêm os nomes da época.

## Considered Options

- **Aceitar os dois nomes por algumas versões:** não há usuário público conhecido para proteger, e cada par de nomes seria mais código no portão.
- **Converter o arquivo antigo sozinho, com um aviso:** o portão dependeria de uma tradução que o time não vê, e o aviso no log da Action passa despercebido.
- **Trocar só o que aparece na tela (status e configuração) e deixar os slugs:** o relatório em inglês continuaria com `autorizacao-tenant`, e o site continuaria precisando do glossário.
- **Deixar para a 2.0:** com usuários, a mesma troca quebraria a proteção de branch de cada time.
