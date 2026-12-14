# Regras por caminho escritas pelo Apontiq, sem agente e sem texto de comentário

O `apontiq rules` (#231, spec #131) transforma o review previsto por caminho em arquivos de `.claude/rules/`, que o Claude Code carrega quando mexe naqueles arquivos. A spec previa um brief com exemplos de comentário, entregue ao agente do dev pelo `--run`, que escreveria as regras. O dono aceitou a mudança na triagem de 2026-12-14.

O Apontiq escreve os arquivos sozinho, sem agente e sem modelo. Cada arquivo leva só texto do próprio Apontiq:
- o caminho;
- o slug do tema e a descrição dele na taxonomia;
- as contagens.

Nenhum texto de comentário de review entra no arquivo. Por quê:

- **O arquivo de regras é configuração de agente.** Toda sessão futura do Claude Code o carrega quando mexe naquele caminho. O [ADR-0006](0006-run-so-edita.md) trata `.claude/` como caminho sensível: o `--run` avisa quando o agente mexe ali, e o `--restricted` recusa escrita em configuração sem uma pessoa para aprovar. Um comando cujo produto é exatamente esse caminho bate de frente com o `--run`.
- **Texto de comentário é dado não confiável.** Passado por um agente para um arquivo que toda sessão carrega, um comentário injetado vira uma instrução que persiste depois do PR. Tirar os exemplos e o agente fecha esse caminho por construção.
- **Sem modelo, a saída é determinística.** O comando roda como o `preflight`: só com o cache do `scan`, sem rede e sem custo. Ele é testável e idempotente: rodar de novo sem histórico novo não muda nada.

Como fica:
- **Arquivos:** um por caminho, em `.claude/rules/apontiq/`, com `paths` no front matter e um bullet por tema.
- **Texto estável do bullet:** o bullet não muda entre execuções, e as contagens ficam num comentário HTML logo abaixo dele. Um bullet editado é uma regra nova para o `scan`, que reiniciaria a medição do efeito a cada execução.
- **Marcador:** uma linha marca o arquivo como gerado. O `--write` só reescreve arquivo com o marcador e nunca apaga nada. Um arquivo sem o marcador é do time.
- **Tema sem classificador:** o `scan` tira o tema de um bullet gerado do slug que abre o bullet, sem mandá-lo ao classificador de regras.
- **Primeiro formato:** só `.claude/rules/`, que o `scan` lê desde a #93. Cursor e Copilot esperam a #110.

O preço é uma regra genérica: a descrição do tema, e não um texto escrito por quem leu o código. O dev pode reescrever o texto. Se tirar o marcador, o arquivo passa a ser dele, e o `scan` continua medindo o efeito.

## Considered Options

- **Brief para o agente do dev, com `--run` (a spec original):** daria regras mais específicas, mas leva texto não confiável para a configuração de todas as sessões seguintes, e o `--run` já trata esse caminho como sensível.
- **Brief sem exemplos, ainda pelo agente:** tira o texto de comentário, mas mantém um agente escrevendo configuração de agente, e a saída deixa de ser determinística e de graça.
- **O Apontiq chamando o modelo para escrever o texto da regra:** gasta a assinatura do dev a cada execução, e a saída muda de uma execução para outra. Cada mudança reinicia a medição do efeito.
