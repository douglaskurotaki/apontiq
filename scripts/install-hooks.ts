// Uso: node scripts/install-hooks.ts (o `npm ci` roda sozinho, pelo script `prepare`).
// Instala o `pre-commit` do git. Nunca falha: um clone sem o hook ainda tem a verificação do CI.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { installPreCommitHook } from "./pre-commit-hook.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

function git(args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trimEnd();
  } catch {
    return null;
  }
}

try {
  const skipped = installPreCommitHook(root, git);
  if (skipped) console.error(`install-hooks: ${skipped}`);
} catch (error) {
  console.error(`install-hooks: ${error instanceof Error ? error.message : String(error)}`);
}
