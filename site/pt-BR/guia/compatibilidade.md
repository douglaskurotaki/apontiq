# Compatibilidade

Em que dá para confiar ao atualizar o Apontiq, para um script, a configuração do time ou uma proteção de branch não quebrar.

::: warning Vale a partir da 1.0
Até a 1.0, uma versão minor (0.7, 0.8) ainda pode mudar o que está nesta página. O [CHANGELOG](https://github.com/douglaskurotaki/apontiq/blob/main/CHANGELOG.md) marca cada quebra, e a página de [Configuração](/pt-BR/guia/configuracao#da-0-6) traz o passo a passo da última. Até lá, fixe a versão: `npx apontiq@0.7.0`, ou a tag exata da [Action](/pt-BR/github-action).
:::

## O que não muda dentro de uma versão maior

| Superfície | O que não muda |
|---|---|
| Comandos e flags | Os nomes, o que fazem e os padrões de tudo o que o `--help` lista |
| `--json` | Dentro de uma `schemaVersion`, só entram chaves. Uma `schemaVersion` nova só vem com uma versão maior nova |
| [`.apontiq.json`](/pt-BR/guia/configuracao) | As chaves, os valores e os padrões. Um arquivo válido continua válido |
| [GitHub Action](/pt-BR/github-action) | As entradas, as permissões pedidas e o contexto `apontiq/closure`. Uma entrada nova é opcional |
| Status de fechamento | O que dá `failure`. Uma regra mais dura entra desligada, dentro de `check` |
| Código de saída | 0 é sucesso, e qualquer outro é falha. Com [`--run`](/pt-BR/comandos/run), é o código do agente |
| Identificadores | Os [estados](/pt-BR/guia/como-funciona#achado-e-fechamento) e os [slugs de tema](/pt-BR/guia/como-funciona#temas-e-graves) |

## O que pode mudar em qualquer versão

- O texto dos relatórios em markdown e HTML, do brief, das regras geradas e dos erros. Para ler a saída num script, use o `--json`.
- O tema que o modelo dá a uma thread: a mesma thread pode receber outro tema em outra execução.
- O modelo padrão, que segue os nomes dos fornecedores.
- O formato do cache. Uma versão nova lê o cache antigo, ou o descarta e classifica de novo.
- As versões mínimas do Claude Code e do Codex.
- O que o `--help` não lista.

## O que uma versão minor pode acrescentar

- Uma chave no `--json`, então ignore as que você não conhece.
- Um tema na taxonomia, nunca grave: um tema grave novo deixaria o status de fechamento mais duro para todos.
- Uma chave no `.apontiq.json`. A promessa é de uma versão nova ler um arquivo antigo, não o contrário: uma CLI mais antiga para numa chave que não conhece, e uma Action mais antiga deixa de fora uma chave de topo, com aviso.

## Como algo sai

O que vai sair avisa por pelo menos uma versão minor e só some na maior seguinte. A versão mínima do Node só sobe numa maior.

Há uma exceção: uma correção de segurança, ou de um status de fechamento que dizia `success` quando não devia, pode vir numa patch. A entrada do CHANGELOG começa dizendo isso.
