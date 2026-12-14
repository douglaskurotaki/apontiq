import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { RuleClassifier } from "../src/classify/rules.ts";
import { classifyRulesWithCache } from "../src/classify/rules-cached.ts";
import { planPathRules } from "../src/domain/path-rules.ts";
import { rulesByPath } from "../src/domain/preflight.ts";
import type { PathPrior } from "../src/domain/priors.ts";
import { extractRules } from "../src/domain/team-rules.ts";
import { TAXONOMY_VERSION } from "../src/domain/taxonomy.ts";
import type { PullRequest } from "../src/domain/types.ts";
import type { Git } from "../src/git.ts";
import type { Language } from "../src/i18n/language.ts";
import { main } from "../src/main.ts";
import { cacheDir, createCache, type ClassificationCache } from "../src/store/cache.ts";
import { comment, fakeContext, pullRequest, thread } from "./fixtures.ts";

const REPO = { owner: "acme", name: "api" };
const FILE = ".claude/rules/apontiq";

/**
 * In the 90 days before Dec 7, 2026: db/migrate leans to migration-schema and app/graphql/types to
 * autorizacao-tenant (both lift 5); app/models is plain style. `extra` adds threads to the history.
 */
function history(extra: Array<{ path: string; theme: string; count: number }> = []): { prs: PullRequest[]; classifications: ClassificationCache } {
  const classifications: ClassificationCache = {};
  const threads = (path: string, theme: string, count: number) =>
    Array.from({ length: count }, (_, index) => {
      const t = thread([comment("bruno", `SECRET-COMMENT-TEXT ${theme} ${index}`, { createdAt: "2026-11-01T00:00:00Z" })], { path });
      classifications[t.id] = { theme, newLabel: null, verdict: "sem_resposta", classifier: "fake", taxonomyVersion: TAXONOMY_VERSION, classifiedAt: "2026-12-01T00:00:00Z" };
      return t;
    });
  const all = [
    ...threads("db/migrate/2026_add_index.rb", "migration-schema", 6),
    ...threads("db/migrate/2026_add_index.rb", "nomeacao-estilo", 4),
    ...threads("app/graphql/types/user_type.rb", "autorizacao-tenant", 5),
    ...threads("app/graphql/types/user_type.rb", "nomeacao-estilo", 5),
    ...threads("app/models/user.rb", "nomeacao-estilo", 30),
    ...extra.flatMap((entry) => threads(entry.path, entry.theme, entry.count)),
  ];
  return { prs: [pullRequest(7, all, { mergedAt: "2026-11-20T00:00:00Z" })], classifications };
}

async function withRepo<T>(body: (root: string, cache: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "apontiq-rules-"));
  const root = join(dir, "api");
  await mkdir(root);
  try {
    return await body(root, join(dir, "cache"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function seed(cache: string, extra?: Parameters<typeof history>[0]) {
  const { prs, classifications } = history(extra);
  const store = createCache(cacheDir(REPO, { APONTIQ_CACHE_DIR: cache }));
  await store.savePullRequests(prs);
  await store.saveClassifications(classifications);
}

function clone(root: string, origin = "git@github.com:acme/api.git"): Git {
  return async (args) => {
    if (args.includes("--show-toplevel")) return root;
    if (args.join(" ") === "remote get-url origin") return origin;
    throw new Error(`unexpected git ${args.join(" ")}`);
  };
}

async function rules(root: string, cache: string, args: string[] = [], language: Language = "en") {
  let network = 0;
  const offline = async (): Promise<never> => {
    network += 1;
    throw new Error("no network in tests");
  };
  const ctx = fakeContext({ language, cwd: root, env: { APONTIQ_CACHE_DIR: cache }, git: clone(root), graphql: offline, rest: offline });
  const code = await main(["rules", "--repo", "acme/api", ...args], ctx);
  assert.equal(network, 0, "rules never calls GitHub");
  return { code, out: ctx.out.join(""), error: ctx.logs.at(-1) ?? "" };
}

const read = (root: string, name: string) => readFile(join(root, FILE, name), "utf8");

describe("apontiq rules", () => {
  it("shows the files it would write, one per path, without writing anything", async () => {
    await withRepo(async (root, cache) => {
      await seed(cache);
      const { code, out } = await rules(root, cache);
      assert.equal(code, 0);
      assert.match(out, /^# Path rules for acme\/api\n\n2 paths with a theme above the cut/);
      assert.match(out, /Nothing was written: run `apontiq rules --write`/);
      assert.match(out, /## `\.claude\/rules\/apontiq\/app-graphql-types\.md` \(new file\)\n\n```markdown\n---\npaths:\n {2}- "app\/graphql\/types\/\*\*"\n---\n<!-- apontiq:rules /);
      assert.match(out, /- `autorizacao-tenant` \(severe\): review keeps pointing at this under `app\/graphql\/types\/`\. Before you finish a change here, check: missing authorization, leak between accounts or tenants, wrong access scope, existence oracle\.\n {2}<!-- 5 of 10 review threads under app\/graphql\/types\/ \(50%, 5× the repository\) -->/);
      assert.match(out, /## `\.claude\/rules\/apontiq\/db-migrate\.md` \(new file\)/);
      assert.match(out, /- `migration-schema`: review keeps pointing at this under `db\/migrate\/`\./);
      assert.doesNotMatch(out, /app\/models/);
      await assert.rejects(readFile(join(root, FILE, "db-migrate.md")), { code: "ENOENT" });
    });
  });

  it("writes the files with --write, and a second run changes nothing", async () => {
    await withRepo(async (root, cache) => {
      await seed(cache);
      const first = await rules(root, cache, ["--write"]);
      assert.equal(first.code, 0);
      assert.match(first.out, /- `\.claude\/rules\/apontiq\/db-migrate\.md`: new file\n/);
      assert.match(first.out, /Review the diff \(`git status`, `git diff`\) and commit the files you want to keep\./);
      const written = await read(root, "db-migrate.md");
      assert.match(written, /^---\npaths:\n {2}- "db\/migrate\/\*\*"\n---\n<!-- apontiq:rules · Written by `apontiq rules --write` from the review history of acme\/api\. Delete this line to make the file yours: Apontiq will leave it alone\. -->\n\n# Review history: db\/migrate\n\n- `migration-schema`: /);
      assert.ok(written.endsWith("-->\n"));

      const second = await rules(root, cache, ["--write"]);
      assert.match(second.out, /- `\.claude\/rules\/apontiq\/db-migrate\.md`: unchanged\n/);
      assert.equal(await read(root, "db-migrate.md"), written);
    });
  });

  it("rewrites a file that keeps the marker and leaves alone one without it", async () => {
    await withRepo(async (root, cache) => {
      await seed(cache);
      await mkdir(join(root, FILE), { recursive: true });
      const stale = "---\npaths:\n  - \"db/migrate/**\"\n---\n<!-- apontiq:rules · old -->\n\n- `migration-schema`: an older text from a previous run of the command.\n";
      const owned = "---\npaths:\n  - \"app/graphql/types/**\"\n---\n\n- Every resolver checks the current account before loading a record.\n";
      await writeFile(join(root, FILE, "db-migrate.md"), stale);
      await writeFile(join(root, FILE, "app-graphql-types.md"), owned);

      const { out } = await rules(root, cache, ["--write"]);
      assert.match(out, /- `\.claude\/rules\/apontiq\/db-migrate\.md`: updated\n/);
      assert.match(out, /- `\.claude\/rules\/apontiq\/app-graphql-types\.md`: left as is: it has no Apontiq marker, so it is yours\n/);
      assert.notEqual(await read(root, "db-migrate.md"), stale);
      assert.equal(await read(root, "app-graphql-types.md"), owned);
    });
  });

  it("never puts review comment text in a file", async () => {
    await withRepo(async (root, cache) => {
      await seed(cache);
      const { out } = await rules(root, cache, ["--write"]);
      for (const name of ["db-migrate.md", "app-graphql-types.md"]) assert.doesNotMatch(await read(root, name), /SECRET-COMMENT-TEXT/);
      assert.doesNotMatch(out, /SECRET-COMMENT-TEXT/);
    });
  });

  it("leaves out a path that cannot be written as a glob", async () => {
    await withRepo(async (root, cache) => {
      await seed(cache, [{ path: "lib/`run this`/x.rb", theme: "segredo-ou-dado-sensivel", count: 10 }]);
      const { out } = await rules(root, cache);
      assert.match(out, /1 path was left out: its name has a character that does not fit in a glob\./);
      assert.doesNotMatch(out, /run this/);
    });
  });

  it("says what to do without a scan cache or a theme above the cut, in both languages", async () => {
    const expected = {
      en: {
        noCache: "apontiq: There is no scan cache for acme/api. Run `apontiq scan --repo acme/api` first.",
        none: /No path has a theme above the cut \(lift ≥ 2× and at least 3 threads of the theme\) in the review history from Sep 8, 2026 to Dec 7, 2026\. Run `apontiq scan` with the classifier \(without `--no-classify`\) or widen the window with `--window`\./,
      },
      "pt-BR": {
        noCache: "apontiq: Não há cache do scan para acme/api. Rode `apontiq scan --repo acme/api` primeiro.",
        none: /Nenhum caminho tem tema acima do corte \(lift ≥ 2× e pelo menos 3 threads do tema\) no histórico de review de 08\/09\/2026 a 07\/12\/2026\. Rode o `apontiq scan` com o classificador \(sem `--no-classify`\) ou alargue a janela com `--window`\./,
      },
    };
    for (const language of ["en", "pt-BR"] as const) {
      await withRepo(async (root, cache) => {
        const missing = await rules(root, cache, [], language);
        assert.equal(missing.code, 1);
        assert.equal(missing.error, expected[language].noCache);

        const store = createCache(cacheDir(REPO, { APONTIQ_CACHE_DIR: cache }));
        await store.savePullRequests([pullRequest(7, [thread([comment("bruno", "x")])], { mergedAt: "2026-11-20T00:00:00Z" })]);
        const none = await rules(root, cache, [], language);
        assert.equal(none.code, 0);
        assert.match(none.out, expected[language].none);
      });
    }
  });

  it("writes the rules in pt-BR when the run speaks pt-BR", async () => {
    await withRepo(async (root, cache) => {
      await seed(cache);
      await rules(root, cache, ["--write"], "pt-BR");
      const written = await read(root, "db-migrate.md");
      assert.match(written, /<!-- apontiq:rules · Gerado pelo `apontiq rules --write` a partir do histórico de review de acme\/api\. Apague esta linha para ficar com o arquivo: o Apontiq deixa de mexer nele\. -->/);
      assert.match(written, /# Histórico de review: db\/migrate/);
      assert.match(written, /- `migration-schema`: o review aponta isto com frequência em `db\/migrate\/`\. Antes de terminar uma mudança aqui, confira: /);
      assert.match(written, /<!-- 6 de 10 threads de review em db\/migrate\/ \(60%, 5× o repositório\) -->/);
    });
  });

  it("never reads or writes through a symbolic link that leads outside the clone", async () => {
    await withRepo(async (root, cache) => {
      await seed(cache);
      const outside = join(root, "..", "outside");
      await mkdir(outside);
      await mkdir(join(root, ".claude", "rules"), { recursive: true });
      await symlink(outside, join(root, FILE));
      const linked = await rules(root, cache, ["--write"]);
      assert.equal(linked.code, 1);
      assert.match(linked.error, /^apontiq: `\.claude\/rules\/apontiq\/app-graphql-types\.md` leads outside the clone through a symbolic link, so apontiq rules does not read or write it\./);
      assert.deepEqual(await readdir(outside), []);

      await rm(join(root, FILE));
      await mkdir(join(root, FILE));
      const target = join(outside, "target.md");
      await writeFile(target, "<!-- apontiq:rules · theirs -->\n");
      await symlink(target, join(root, FILE, "db-migrate.md"));
      const pt = await rules(root, cache, ["--write"], "pt-BR");
      assert.equal(pt.code, 1);
      assert.match(pt.error, /^apontiq: `\.claude\/rules\/apontiq\/db-migrate\.md` leva para fora do clone por um link simbólico, e o apontiq rules não o lê nem grava\./);
      assert.equal(await readFile(target, "utf8"), "<!-- apontiq:rules · theirs -->\n");
      await assert.rejects(read(root, "app-graphql-types.md"), { code: "ENOENT" });
    });
  });

  it("follows a symbolic link that stays inside the clone, and leaves no temporary file", async () => {
    await withRepo(async (root, cache) => {
      await seed(cache);
      await mkdir(join(root, "shared", "rules"), { recursive: true });
      await symlink(join(root, "shared"), join(root, ".claude"));
      const { code } = await rules(root, cache, ["--write"]);
      assert.equal(code, 0);
      assert.deepEqual((await readdir(join(root, "shared", "rules", "apontiq"))).sort(), ["app-graphql-types.md", "db-migrate.md"]);
    });
  });

  it("asks for a clone of the repository it reads, in both languages", async () => {
    const expected = {
      en: "apontiq: apontiq rules writes into the repository: run it inside a clone of acme/api.",
      "pt-BR": "apontiq: O apontiq rules grava no repositório: rode-o dentro de um clone de acme/api.",
    };
    const outside: Git = async () => Promise.reject(new Error("not a repo"));
    for (const language of ["en", "pt-BR"] as const) {
      for (const git of [outside, null]) {
        await withRepo(async (root, cache) => {
          await seed(cache);
          const ctx = fakeContext({ language, cwd: root, env: { APONTIQ_CACHE_DIR: cache }, git: git ?? clone(root, "git@github.com:other/project.git") });
          assert.equal(await main(["rules", "--repo", "acme/api", "--write"], ctx), 1);
          assert.equal(ctx.logs.at(-1), expected[language]);
          await assert.rejects(read(root, "db-migrate.md"), { code: "ENOENT" });
        });
      }
    }
  });
});

describe("planPathRules", () => {
  const prior = (prefix: string): PathPrior => ({ prefix, prefixThreads: 10, theme: "migration-schema", threads: 6, share: 0.6, lift: 5 });
  const names = (...prefixes: string[]) => Object.fromEntries(planPathRules(prefixes.map(prior)).files.map((file) => [file.prefix, file.file.slice(`${FILE}/`.length)]));

  it("names the file of a path from the path alone, whatever other paths make the cut", () => {
    const both = names("app-a/b", "app/a-b", "db/migrate");
    assert.equal(both["db/migrate"], "db-migrate.md");
    assert.notEqual(both["app-a/b"], both["app/a-b"]);
    assert.equal(names("app/a-b")["app/a-b"], both["app/a-b"]);
    assert.equal(names("app-a/b")["app-a/b"], both["app-a/b"]);
  });

  it("keeps the name of a deep path short enough for the file system", () => {
    const long = (end: string) => ["a".repeat(100), "b".repeat(100), `${"c".repeat(99)}${end}`].join("/");
    const files = names(long("1"), long("2"));
    for (const name of Object.values(files)) assert.ok(Buffer.byteLength(name) <= 255, name);
    assert.notEqual(files[long("1")], files[long("2")]);
    const wide = names(["á".repeat(100), "é".repeat(100)].join("/"));
    for (const name of Object.values(wide)) assert.ok(Buffer.byteLength(name) <= 255, name);
  });
});

describe("scan reading a generated rule", () => {
  /** One commit adding `content` to `file`, shown whole, as `RULE_LOG_ARGS` asks for. */
  const log = (file: string, content: string) => {
    const lines = content.replace(/\n$/, "").split("\n");
    return [`commit ${"1".repeat(40)} 2026-12-07T00:00:00Z`, "", `diff --git a/${file} b/${file}`, `--- /dev/null`, `+++ b/${file}`, `@@ -0,0 +1,${lines.length} @@`, ...lines.map((line) => `+${line}`), ""].join("\n");
  };
  /** Records what it was asked and answers `outro` for every rule. */
  const recording = () => {
    const asked: string[] = [];
    const classifier: RuleClassifier = {
      name: "recording",
      classifyRules: async (batch) => {
        asked.push(...batch.map((rule) => rule.text));
        return new Map(batch.map((rule) => [rule.key, { theme: "outro", newLabel: null }]));
      },
    };
    return { classifier, asked };
  };
  const memory = () => {
    let saved = {};
    return { loadRuleClassifications: async () => saved, saveRuleClassifications: async (cache: object) => void (saved = cache) };
  };

  it("takes the theme from the generated rule, without the classifier", async () => {
    await withRepo(async (root, cache) => {
      await seed(cache);
      await rules(root, cache, ["--write"]);
      const content = await read(root, "app-graphql-types.md");
      const extracted = extractRules(log(`${FILE}/app-graphql-types.md`, content));
      assert.equal(extracted.length, 1);
      assert.deepEqual(extracted[0]!.paths, ["app/graphql/types/**"]);
      assert.deepEqual(extracted[0]!.currentPaths, ["app/graphql/types/**"]);
      const { classifier, asked } = recording();
      const [rule] = await classifyRulesWithCache(extracted, { classifier, cache: memory(), reclassify: false, log: () => {}, language: "en" });
      assert.deepEqual(asked, []);
      assert.equal(rule!.theme, "autorizacao-tenant");
      assert.equal(rule!.classified, true);
    });
  });

  it("reaches the preflight of a diff under its path, and only there", async () => {
    await withRepo(async (root, cache) => {
      await seed(cache);
      await rules(root, cache, ["--write"]);
      const content = await read(root, "app-graphql-types.md");
      const [rule] = await classifyRulesWithCache(extractRules(log(`${FILE}/app-graphql-types.md`, content)), { classifier: recording().classifier, cache: memory(), reclassify: false, log: () => {}, language: "en" });
      const touched = rulesByPath([rule!], ["app/graphql/types/user_type.rb"], []);
      assert.deepEqual(touched.pathRules.rules.map((r) => [r.file, r.globs, r.paths]), [[`${FILE}/app-graphql-types.md`, ["app/graphql/types/**"], ["app/graphql/types/user_type.rb"]]]);
      assert.deepEqual(rulesByPath([rule!], ["app/models/user.rb"], []).pathRules.rules, []);
    });
  });

  it("still sends a rule from a file without the marker to the classifier", async () => {
    const content = "---\npaths:\n  - \"app/**\"\n---\n\n- `autorizacao-tenant`: review keeps pointing at this under `app/`.\n";
    const extracted = extractRules(log(".claude/rules/mine.md", content));
    const { classifier, asked } = recording();
    const [rule] = await classifyRulesWithCache(extracted, { classifier, cache: memory(), reclassify: false, log: () => {}, language: "en" });
    assert.deepEqual(asked, ["`autorizacao-tenant`: review keeps pointing at this under `app/`."]);
    assert.equal(rule!.theme, "outro");
  });
});
