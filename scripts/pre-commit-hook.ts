// O `pre-commit` do git que roda o typecheck e os testes, e a instalação dele em `.git/hooks`.
// Não use um `core.hooksPath` apontado para uma pasta versionada: o checkout do PR de um fork rodaria qualquer hook
// que ele trouxesse.
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const MARKER = "# apontiq:pre-commit";

// O git passa GIT_DIR e GIT_INDEX_FILE ao hook: sem o `unset`, um git chamado pela verificação mexeria neste
// repositório. O `--if-present` deixa passar o commit numa branch anterior ao script `check`.
export const PRE_COMMIT_HOOK = `#!/bin/sh
${MARKER} (gerado por scripts/install-hooks.ts; o próximo \`npm ci\` reescreve este arquivo)
unset $(git rev-parse --local-env-vars)
if ! output="$(npm run --silent --if-present check 2>&1)"; then
  printf '%s\\n' "$output" | tail -n 60 >&2
  echo 'pre-commit: o typecheck ou os testes falharam; corrija antes do commit.' >&2
  exit 1
fi
`;

/** Devolve a resposta do git sem a quebra de linha final, ou `null` quando o comando falha. */
export type Git = (args: string[]) => string | null;

/** Instala o hook no clone que fica em `root`. Devolve o motivo quando a pessoa precisa saber que ele não entrou. */
export function installPreCommitHook(root: string, git: Git): string | null {
  // Sem esta comparação, o código baixado sem `.git` dentro de outro repositório ganharia o hook no repositório de fora.
  const toplevel = git(["rev-parse", "--show-toplevel"]);
  if (toplevel === null || realpathSync(toplevel) !== realpathSync(root)) return null;

  // Vazio também conta: com ele, o git resolve o hook para `/pre-commit`.
  if (git(["config", "--get", "core.hooksPath"]) !== null) {
    return "o core.hooksPath está configurado, então o pre-commit não foi instalado. Rode `npm run check` antes de cada commit.";
  }
  const file = git(["rev-parse", "--path-format=absolute", "--git-path", "hooks/pre-commit"]);
  if (file === null) return "o git não informou a pasta de hooks, então o pre-commit não foi instalado.";
  if (existsSync(file) && !readFileSync(file, "utf8").includes(MARKER)) {
    return `${file} já existe e não é do Apontiq, então ficou como estava. Rode \`npm run check\` antes de cada commit.`;
  }
  mkdirSync(dirname(file), { recursive: true });
  // Todos os worktrees dividem este arquivo. O `rename` troca o hook inteiro de uma vez: um commit em andamento
  // termina com a versão que abriu, e uma instalação interrompida não deixa um hook pela metade.
  const complete = `${file}.${process.pid}.tmp`;
  writeFileSync(complete, PRE_COMMIT_HOOK);
  chmodSync(complete, 0o755);
  renameSync(complete, file);
  return null;
}
