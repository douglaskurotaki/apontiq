@AGENTS.md

<!--
Para mantenedores: o AGENTS.md, importado acima, é o arquivo comum ao Claude Code, ao Codex e ao Antigravity. Uma regra
que vale para todos entra lá. Este arquivo guarda só o que é do Claude Code. Onde mora cada coisa:
- regra de uma área do código: .claude/rules/<tema>.md, com `paths` no frontmatter (carrega quando o Claude abre
  um arquivo da área). Os outros agentes chegam a ela pela tabela "Regras por área" do AGENTS.md: um arquivo novo ou
  um `paths` diferente muda a tabela também;
- procedimento de vários passos: .claude/skills/<nome>/SKILL.md;
- o que precisa acontecer sempre: um hook do git, que vale para qualquer agente (hoje: o `pre-commit` de
  scripts/pre-commit-hook.ts, com typecheck e testes);
- preferência pessoal: CLAUDE.local.md, que fica fora do git.
Para ver o que carregou numa sessão, use /context all. Para auditar as instruções, use /doctor prompt-audit.
-->
