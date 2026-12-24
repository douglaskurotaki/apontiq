# Regras por caminho: `apontiq rules`

Transforma o review previsto por caminho em regras que o Claude Code só carrega quando mexe naqueles arquivos. Onde o review aponta o mesmo tema com frequência, o `rules` grava um arquivo em `.claude/rules/apontiq/` com o caminho no front matter e, para cada tema, o que conferir. O agente lê a regra enquanto escreve o código, antes de alguém abrir o PR, sem ninguém precisar lembrar de rodar o [`preflight`](/pt-BR/comandos/preflight).

```bash
apontiq scan --since 6m             # uma vez, para ter um cache com temas
apontiq rules                       # mostra os arquivos que gravaria
apontiq rules --write               # grava; revise o diff e faça o commit
```

````markdown
# Regras por caminho de acme/api

2 caminhos com tema acima do corte (lift ≥ 2× e pelo menos 3 threads do tema) no histórico de review de 08/09/2026 a 07/12/2026.

Nada foi gravado: rode `apontiq rules --write` para gravar estes arquivos, depois revise o diff e faça o commit.

## `.claude/rules/apontiq/db-migrate.md` (arquivo novo)

```markdown
---
paths:
  - "db/migrate/**"
---
<!-- apontiq:rules · Gerado pelo `apontiq rules --write` a partir do histórico de review de acme/api. Apague esta linha para ficar com o arquivo: o Apontiq deixa de mexer nele. -->

# Histórico de review: db/migrate

- `schema-migration`: o review aponta isto com frequência em `db/migrate/`. Antes de terminar uma mudança aqui, confira: migration perigosa (lock em tabela grande, alteração não instantânea), schema editado à mão, índice faltando.
  <!-- 12 de 20 threads de review em db/migrate/ (60%, 7,5× o repositório) -->
```
…
````

Com `--write`, a saída diz o que aconteceu com cada arquivo:

```markdown
- `.claude/rules/apontiq/app-graphql-types.md`: arquivo novo
- `.claude/rules/apontiq/db-migrate.md`: sem mudança

Revise o diff (`git status`, `git diff`) e faça o commit dos arquivos que quiser manter.
```

## Opções

| Opção | Padrão | O que faz |
|---|---|---|
| `--repo <dono/nome>` | remote `origin` | Repositório cujo cache é usado |
| `--window <janela>` | `preflight.window`, ou `90d` | Histórico considerado: `90d`, `6w`, `6m`, `1y` ou `AAAA-MM-DD` |
| `--write` | — | Grava os arquivos em vez de mostrá-los |

## Como funciona

- **O mesmo corte do `preflight`:** um caminho ganha arquivo quando algum tema aparece ali pelo menos `preflight.minLift` vezes mais que no repositório inteiro, com pelo menos `preflight.minSupport` threads do tema, num caminho com pelo menos 10 threads (veja [Configuração](/pt-BR/guia/configuracao)). Os caminhos são cortados em prefixos de até 3 diretórios, como no relatório do scan. Ficam de fora os arquivos na raiz do repositório e o tema `other`.
- **Sem rede e sem modelo:** só lê o cache do `scan` e grava dentro do clone. Precisa rodar dentro de um clone do repositório. Sem cache do scan, sai com erro e diz para rodar `apontiq scan` antes. Quando nenhum caminho passa no corte, diz isso e o que fazer.
- **Só texto do Apontiq no arquivo:** o caminho, o slug do tema, a descrição do tema na taxonomia e as contagens. Nenhum texto de comentário de review entra, porque qualquer pessoa escreve um comentário e o arquivo de regras é lido por toda sessão de agente que mexe no caminho ([ADR-0016](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0016-regras-por-caminho-sem-agente.md)). Um caminho cujo nome tem um caractere fora de letras, dígitos, `_`, `.`, `-`, `@`, `+` e `/` (aspas, crase, caractere de glob, espaço) fica de fora, e a saída diz quantos.
- **Nome dos arquivos:** o nome sai só do caminho, para a próxima execução achar o mesmo arquivo: `db/migrate` vira `db-migrate.md`. Um caminho que não dá para ler de volta nessa forma (um `-` ou uma maiúscula num diretório, um caractere que o nome descarta) ou longo demais ganha um hash curto do caminho: `app-a-b--87d130fb.md`.
- **De quem é o arquivo:** a linha `<!-- apontiq:rules … -->` marca o arquivo como gerado. O `--write` cria os arquivos novos e só reescreve os que ainda têm o marcador. Apague o marcador para ficar com o arquivo: o Apontiq não mexe mais nele, e a saída o mostra como mantido. Nada é apagado, commitado ou enviado. Se um link simbólico leva o `.claude`, uma pasta dentro dele ou um arquivo gerado para fora do clone, o comando para antes de gravar qualquer coisa e diz qual é o arquivo.
- **Regras estáveis:** o texto de cada bullet não muda entre execuções; as contagens ficam no comentário logo abaixo. Isso importa para a medição: um bullet editado é uma regra nova para o `scan`, que recomeçaria a comparação de antes e depois. Duas coisas reescrevem o texto: uma execução com a CLI em outro [idioma](/pt-BR/comandos/#idioma), então mantenha um idioma por repositório, e um tema que entra ou sai do `check.severeThemes` do `.apontiq.json`, o que põe ou tira o "(grave)" do bullet. Depois de qualquer uma delas, o `scan` mede o bullet como uma regra nova.
- **Medida pelo scan:** o próximo [`scan`](/pt-BR/comandos/scan#regras-do-time) lê as regras geradas na seção Regras do time, tira o tema do slug no começo de cada bullet (sem chamar o classificador) e compara a fatia do tema antes e depois da entrada da regra, contando só as threads no caminho do arquivo. O [`preflight`](/pt-BR/comandos/preflight) também lista uma regra gerada quando o diff toca o caminho dela.
