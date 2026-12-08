#!/usr/bin/env bash
# PreToolUse do Claude Code: roda typecheck e testes antes de um `git commit`.
# Sair com 2 bloqueia o commit e devolve o stderr ao Claude; qualquer outro problema do próprio hook deixa passar.
# Roda no diretório da sessão (o campo `cwd` da entrada), não no $CLAUDE_PROJECT_DIR, para testar a worktree certa.
set -uo pipefail

input="$(cat)"
cwd="$(printf '%s' "$input" | node -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { try { process.stdout.write(JSON.parse(s).cwd ?? ""); } catch {} });' 2>/dev/null)"
root="$(git -C "${cwd:-${CLAUDE_PROJECT_DIR:-.}}" rev-parse --show-toplevel 2>/dev/null)" || exit 0
cd "$root" || exit 0

if ! output="$(npm run --silent typecheck 2>&1)"; then
  printf 'npm run typecheck falhou; corrija antes do commit:\n%s\n' "$(printf '%s' "$output" | tail -n 40)" >&2
  exit 2
fi
if ! output="$(npm test --silent 2>&1)"; then
  printf 'npm test falhou; corrija antes do commit:\n%s\n' "$(printf '%s' "$output" | tail -n 60)" >&2
  exit 2
fi
exit 0
