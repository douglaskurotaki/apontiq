# Achado grave resolvido sem registro pode continuar pendente no portão

No fechamento (ADR-0005), um achado que ninguém respondeu, mas que alguém marcou como resolvido no GitHub, fica em `resolvido_sem_registro`. Esse estado é uma decisão, e o portão do `status --post` o conta como decidido. Para um achado grave, isso quer dizer que basta um clique em "Resolve conversation" para o `apontiq/fechamento` sair `success` com um achado de autorização ou de segredo aberto, mesmo com a linha intacta. No estudo aberto, 44% das threads de bots foram resolvidas sem nenhuma pessoa escrever nada, e 25% com a linha intacta. O portão do Claude Approvals também não aceita esse clique como decisão enquanto a política não diz quem pode fechar, mas só nos achados do próprio Claude.

A decisão vem da issue #240.

`check.silentGraveResolve` no `.apontiq.json`:
- **`"passa"`**, o padrão, mantém o portão de antes.
- **`"pendente"`** mantém pendente o achado grave que cumpre tudo isto:
  - está em `resolvido_sem_registro`;
  - a thread não está desatualizada, ou seja, a linha não mudou;
  - o PR não foi mergeado;
  - quem marcou a thread como resolvida (`resolvedBy`) não está em `check.graveResolvers`.

O achado continua `pendente`, sem estado novo. Ele conta no `gravePending`, então o status sai `failure`, aparece no `status` com o próximo passo (`apontiq reply <id> --sha` ou `--refuse`) e entra no `resolve`. No `--json` do `status` e do `resolve`, ele ganha `resolvedSilently: true`, e o `schemaVersion` não muda.

Por que assim:
- **Por opção.** O status obrigatório de quem já usa o Apontiq não pode começar a falhar numa atualização. Virar o padrão é outra decisão, depois de medir no estudo quantos achados graves são resolvidos em silêncio.
- **Só com a linha intacta.** Uma thread resolvida e desatualizada é o "Mudou o código" do Placar: o código mudou depois do comentário, e isso é um sinal mecânico, ainda que não prove a correção.
- **Uma lista de logins, como a do Approvals.** O time que confia no clique de um tech lead não precisa trocar de hábito por causa dele. Um `resolvedBy` nulo (usuário apagado, cache antigo) conta como fora da lista, porque o portão falha fechado.
- **Só antes do merge.** O `scan` e o Placar descrevem o histórico, e lá o clique continua sendo `resolvido_sem_registro`. A ordem de sinais do ADR-0005 não muda: a regra só age depois dela, sobre o resultado.
- **O registro já existe.** O `reply` registra a decisão numa thread resolvida sem pedir `--force` (#77). A resposta é um comentário de review, que faz a Action rodar de novo. O `--sha` do autor do PR ou do commit fecha o achado pelo sinal mecânico. O `--refuse` passa pelo veredito do classificador, como qualquer resposta sem SHA (ADR-0005), então sem classificador só o SHA tira o achado do portão.

O que fica de fora:
- **Achados não graves.** O clique continua valendo como decisão para eles.
- **Desfazer o "Resolve" no GitHub.** O Apontiq nunca resolve nem reabre uma thread.
- **Saber quem pode resolver pela permissão no repositório.** Pediria uma chamada a mais por thread, e a lista explícita é mais fácil de auditar.

## Considered Options

- **Ligar por padrão:** fecharia o buraco para todos, mas quebraria o portão de times que resolvem em silêncio por hábito, sem aviso.
- **Contar como pendente também o grave resolvido com a linha alterada:** trataria uma mudança de código como clique vazio, e o `status` pediria registro de algo que provavelmente foi corrigido.
- **Um estado novo, como `resolvido_sem_decisao`:** mudaria os identificadores do `--json` e pediria uma `schemaVersion` nova, quando `pendente` mais um campo já diz o mesmo.
