# O que o Apontiq promete não quebrar a partir da 1.0

A Action com a tag `v1`, o Marketplace (#116) e quem lê o `--json` num script precisam saber em que dá para confiar. A 0.x avisa que uma minor pode mudar o comportamento, e as promessas estavam espalhadas entre ADRs, comentários de código e páginas do site. A decisão vem do spec #278.

A partir da 1.0.0, quebrar um destes pontos pede uma versão maior:

| Superfície | O que fica fixo |
| --- | --- |
| Comandos e flags | Os nomes, o significado e os padrões do que o `--help` lista. |
| `--json` | Dentro de uma `schemaVersion`, só entram chaves. Subir a `schemaVersion` é quebra. |
| `.apontiq.json` | As chaves, os valores e os padrões. Um arquivo válido continua válido. |
| Action | As entradas, as permissões pedidas e o contexto `apontiq/closure`. Uma entrada nova é opcional. |
| Portão | O que dá `failure`. Uma regra mais dura entra desligada, dentro de `check` ([ADR-0018](0018-action-aceita-chave-nova-fora-do-check.md)). |
| Código de saída | 0 é sucesso, e diferente de 0 é falha. Com `--run`, é o do agente. |
| Identificadores | Os estados e os slugs de tema ([ADR-0020](0020-identificadores-em-ingles.md)). |

- **Fica de fora:** o texto do markdown, do HTML, do brief, das regras geradas e dos erros; o tema que o modelo dá a cada thread; os modelos padrão, que seguem os nomes dos fornecedores; o formato do cache, que uma versão nova lê ou descarta; as versões mínimas do Claude Code e do Codex; e o que o `--help` não lista, como o `--config-file`, que só a Action usa.
- **Um tema novo pode entrar numa minor, sem ser grave.** Um tema grave novo, ou um tema que passa a ser grave, endurece o portão de todos. Ele pede uma maior.
- **Uma chave nova no `.apontiq.json` pode entrar numa minor.** Uma CLI mais antiga recusa a chave que não conhece, e uma Action mais antiga deixa de fora a chave de topo, com aviso. A promessa vale para a versão nova lendo o arquivo antigo, não para o contrário.
- **Depreciação:** o que vai sair avisa por pelo menos uma versão minor e só some na maior seguinte.
- **Uma correção de segurança ou de um portão que passava o que não devia pode sair numa patch**, mesmo que dê `failure` onde antes dava `success`. O CHANGELOG diz isso no começo da entrada.
- **O Node mínimo** sobe só numa maior.

Os testes seguram os nomes: `test/compatibility.test.ts` fixa os comandos, as flags, as entradas da Action, as chaves e os padrões do `.apontiq.json`, os estados e os temas, e `test/json-contract.test.ts` fixa as chaves do `--json`. Eles não seguram o significado: uma flag que passa a fazer outra coisa depende do review.

Até a 1.0.0, a página do site diz que a promessa ainda não vale. A 1.0.0 sai depois de 30 dias de uso sem precisar quebrar este contrato (#282).

## Considered Options

- **Prometer também o texto do relatório:** quem lê por máquina tem o `--json`. Congelar o markdown impediria melhorar a frase.
- **Uma versão própria para o contrato do portão:** seria mais um número para o time acompanhar, e a tag da Action já fixa o comportamento.
- **Deixar a `schemaVersion` subir numa minor:** um script que faz `npx apontiq@1` quebraria sem que a versão maior mudasse.
