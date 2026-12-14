import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { installPreCommitHook, PRE_COMMIT_HOOK } from "../scripts/pre-commit-hook.ts";

let root: string;
let hook: string;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "apontiq-hook-")));
  hook = join(root, ".git", "hooks", "pre-commit");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function fakeGit(answers: { toplevel?: string | null; hooksPath?: string | null } = {}) {
  const { toplevel = root, hooksPath = null } = answers;
  return (args: string[]): string | null => {
    if (args.includes("--show-toplevel")) return toplevel;
    if (args.includes("core.hooksPath")) return hooksPath;
    if (args.includes("--git-path")) return hook;
    throw new Error(`unexpected git ${args.join(" ")}`);
  };
}

describe("installPreCommitHook", () => {
  it("creates an executable hook, even without a hooks folder", () => {
    assert.equal(installPreCommitHook(root, fakeGit()), null);
    assert.equal(readFileSync(hook, "utf8"), PRE_COMMIT_HOOK);
    assert.equal(statSync(hook).mode & 0o111, 0o111);
  });

  it("rewrites an older version of its own hook", () => {
    installPreCommitHook(root, fakeGit());
    writeFileSync(hook, `${PRE_COMMIT_HOOK}# old line\n`);
    assert.equal(installPreCommitHook(root, fakeGit()), null);
    assert.equal(readFileSync(hook, "utf8"), PRE_COMMIT_HOOK);
  });

  it("replaces the file instead of rewriting it, so a commit running the old hook in another worktree is not cut short", () => {
    installPreCommitHook(root, fakeGit());
    const old = `${PRE_COMMIT_HOOK}# old line\n`;
    writeFileSync(hook, old);
    const running = openSync(hook, "r");
    try {
      installPreCommitHook(root, fakeGit());
      assert.equal(readFileSync(running, "utf8"), old);
    } finally {
      closeSync(running);
    }
    assert.deepEqual(readdirSync(dirname(hook)), ["pre-commit"], "no temporary file left behind");
  });

  it("keeps a pre-commit hook from somewhere else and says so", () => {
    mkdirSync(join(root, ".git", "hooks"), { recursive: true });
    writeFileSync(hook, "#!/bin/sh\necho mine\n");
    assert.match(installPreCommitHook(root, fakeGit()) ?? "", /já existe/);
    assert.equal(readFileSync(hook, "utf8"), "#!/bin/sh\necho mine\n");
  });

  it("writes nothing when core.hooksPath is set, since the folder may be shared with other repositories", () => {
    assert.match(installPreCommitHook(root, fakeGit({ hooksPath: "/home/dev/hooks" })) ?? "", /core\.hooksPath/);
    assert.equal(existsSync(hook), false);
  });

  it("treats an empty core.hooksPath as set, since git then resolves the hook to /pre-commit", () => {
    assert.match(installPreCommitHook(root, fakeGit({ hooksPath: "" })) ?? "", /core\.hooksPath/);
    assert.equal(existsSync(hook), false);
  });

  it("writes nothing outside a git clone or when the enclosing repository is another one", () => {
    assert.equal(installPreCommitHook(root, fakeGit({ toplevel: null })), null);
    assert.equal(installPreCommitHook(root, fakeGit({ toplevel: tmpdir() })), null);
    assert.equal(existsSync(hook), false);
  });
});

describe("PRE_COMMIT_HOOK", () => {
  function runHook(npm: string) {
    const bin = join(root, "bin");
    mkdirSync(bin);
    const executable = (name: string, body: string) => {
      writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    executable("git", "echo GIT_DIR; echo GIT_INDEX_FILE");
    executable("npm", npm);
    const file = join(root, "pre-commit");
    writeFileSync(file, PRE_COMMIT_HOOK);
    return spawnSync("/bin/sh", [file], {
      cwd: root,
      encoding: "utf8",
      env: { PATH: `${bin}:/usr/bin:/bin`, GIT_DIR: "/repo/.git", GIT_INDEX_FILE: "/repo/.git/index" },
    });
  }

  it("blocks the commit and shows the output when the check fails", () => {
    const result = runHook("echo 'src/x.ts: error TS2322'; exit 1");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /error TS2322/);
  });

  it("stays silent when the check passes", () => {
    const result = runHook("echo '752 tests'");
    assert.equal(result.status, 0);
    assert.equal(result.stdout + result.stderr, "");
  });

  it("does not hand the git variables of the commit to the check", () => {
    const result = runHook(`echo "dir=[$GIT_DIR] index=[$GIT_INDEX_FILE] args=[$*]"; exit 1`);
    assert.match(result.stderr, /dir=\[\] index=\[\] args=\[run --silent --if-present check\]/);
  });
});
