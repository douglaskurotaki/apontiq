import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parseConfig } from "../src/config.ts";
import { errorText } from "../src/i18n/localized-error.ts";
import { findingShortId } from "../src/domain/finding.ts";
import type { Classification } from "../src/domain/types.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import { PULL_REQUEST_QUERY, SAME_HEAD_QUERY, toPullRequest, type PullRequestNode } from "../src/github/pull-requests.ts";
import { main } from "../src/main.ts";
import type { Rest } from "../src/github/rest.ts";
import { createCache } from "../src/store/cache.ts";
import { TAXONOMY_VERSION } from "../src/domain/taxonomy.ts";
import { fakeContext, prNode, threadNode } from "./fixtures.ts";

const SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";

type Node = PullRequestNode["reviewThreads"]["nodes"][number];

function severe(id: string, path: string, flags: Partial<Node>, replies: Array<[string, string]> = []): Node {
  return { ...threadNode(id, [["coderabbitai", `**Achado ${id}**`, "Bot"], ...replies]), path, line: 10, originalLine: 10, ...flags };
}

/** An open PR whose threads are all marked resolved, each one in a different way. */
function openPr(): PullRequestNode {
  return {
    ...prNode(7, "2026-12-01T00:00:00Z", [
      severe("T_SILENT", "app/a.rb", { isResolved: true, resolvedBy: { login: "ana" } }),
      severe("T_GHOST", "app/b.rb", { isResolved: true, resolvedBy: null }),
      severe("T_CHANGED", "app/c.rb", { isResolved: true, isOutdated: true, line: null, resolvedBy: { login: "ana" } }),
      severe("T_TRUSTED", "app/d.rb", { isResolved: true, resolvedBy: { login: "lead" } }),
      severe("T_MINOR", "app/e.rb", { isResolved: true, resolvedBy: { login: "ana" } }),
      severe("T_SHA", "app/f.rb", { isResolved: true, resolvedBy: { login: "ana" } }, [["ana", `feito em ${SHA.slice(0, 7)}`]]),
    ]),
    state: "OPEN",
    mergedAt: null,
  };
}

const THEMES: Record<string, Classification> = {
  T_SILENT: { theme: "tenant-authorization", newLabel: null, verdict: "no_reply" },
  T_GHOST: { theme: "secret-or-sensitive-data", newLabel: null, verdict: "no_reply" },
  T_CHANGED: { theme: "tenant-authorization", newLabel: null, verdict: "no_reply" },
  T_TRUSTED: { theme: "tenant-authorization", newLabel: null, verdict: "no_reply" },
  T_MINOR: { theme: "naming-style", newLabel: null, verdict: "no_reply" },
  T_SHA: { theme: "tenant-authorization", newLabel: null, verdict: "accepted" },
};

function fakeGraphQL(node: PullRequestNode): GraphQL {
  return (async (query: string) => {
    if (query === SAME_HEAD_QUERY) return { repository: { object: null, pullRequest: { headRef: null } } };
    return { repository: { pullRequest: node } };
  }) as GraphQL;
}

interface Call {
  method: string;
  path: string;
  body: unknown;
}

async function run(
  check: Record<string, unknown> | undefined,
  args: string[],
  language: "en" | "pt-BR" = "pt-BR",
  node: PullRequestNode = openPr(),
): Promise<{ code: number; out: string; logs: string; calls: Call[] }> {
  const dir = await mkdtemp(join(tmpdir(), "apontiq-silent-"));
  try {
    // The repository's own .apontiq.json; `status` in the Action reads the base branch's with --config-file instead.
    await writeFile(join(dir, ".apontiq.json"), JSON.stringify(check === undefined ? {} : { check }));
    await createCache(join(dir, "acme", "api")).saveClassifications(
      Object.fromEntries(Object.entries(THEMES).map(([id, c]) => [id, { ...c, classifier: "fake:model", taxonomyVersion: TAXONOMY_VERSION, classifiedAt: "2026-12-01T00:00:00Z" }])),
    );
    const calls: Call[] = [];
    const ctx = fakeContext({
      env: { APONTIQ_CACHE_DIR: dir },
      language,
      cwd: dir,
      git: async (gitArgs: string[]) => (gitArgs.includes("--show-toplevel") ? dir : ""),
      graphql: async () => fakeGraphQL(node),
      rest: async () =>
        (async (method: string, path: string, body?: unknown) => {
          calls.push({ method, path, body });
          return {};
        }) as Rest,
    });
    const code = await main([...args, "--repo", "acme/api", "--no-classify"], ctx);
    return { code, out: ctx.out.join(""), logs: ctx.logs.join("\n"), calls };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const RULE = { silentSevereResolve: "pending", severeResolvers: ["lead"] };

describe("a severe finding resolved without a record (check.silentSevereResolve)", () => {
  it("reads the thread's resolver from GraphQL, and keeps null when GitHub has no user", () => {
    assert.match(PULL_REQUEST_QUERY, /resolvedBy \{ login \}/);
    const pr = toPullRequest(openPr());
    assert.equal(pr.threads.find((thread) => thread.id === "T_SILENT")!.resolvedBy, "ana");
    assert.equal(pr.threads.find((thread) => thread.id === "T_GHOST")!.resolvedBy, null);
  });

  it("changes nothing without the option, or with pass", async () => {
    for (const check of [undefined, { silentSevereResolve: "pass" }]) {
      const { calls } = await run(check, ["status", "7", "--post"]);
      assert.deepEqual((calls[0]!.body as { state: string }).state, "success");
    }
  });

  it("keeps it pending with pending, unless the line changed, a listed login resolved it or a decision was recorded", async () => {
    const { out } = await run(RULE, ["status", "7", "--json"]);
    const report = JSON.parse(out);
    const byThread = new Map<string, { state: string; resolvedSilently: boolean }>(report.findings.map((finding: { threadId: string }) => [finding.threadId, finding]));
    assert.deepEqual(
      Object.fromEntries([...byThread].map(([id, finding]) => [id, [finding.state, finding.resolvedSilently]])),
      {
        T_SILENT: ["pending", true],
        T_GHOST: ["pending", true],
        T_CHANGED: ["resolved_without_record", false],
        T_TRUSTED: ["resolved_without_record", false],
        T_MINOR: ["resolved_without_record", false],
        T_SHA: ["fixed", false],
      },
    );
    assert.equal(report.schemaVersion, 3);
    assert.equal(report.summary.severePending, 2);
    assert.equal(report.summary.pending, 2);
  });

  it("matches the logins of severeResolvers whatever their case, as GitHub does", async () => {
    const { out } = await run({ silentSevereResolve: "pending", severeResolvers: ["LEAD"] }, ["status", "7", "--json"]);
    const trusted = JSON.parse(out).findings.find((finding: { threadId: string }) => finding.threadId === "T_TRUSTED");
    assert.deepEqual([trusted.state, trusted.resolvedSilently], ["resolved_without_record", false]);
  });

  it("fails the closure status, counting both as pending severe findings", async () => {
    const { calls } = await run(RULE, ["status", "7", "--post"]);
    assert.deepEqual(calls[0]!.body, {
      state: "failure",
      context: "apontiq/closure",
      description: "2 graves pendentes · 2 pendentes · 4 decididos",
      target_url: "https://github.com/acme/api/pull/7",
    });
  });

  it("says in the report why each one is still pending and what records the decision, in both languages", async () => {
    const silent = findingShortId("T_SILENT");
    const en = (await run(RULE, ["status", "7"], "en")).out;
    assert.match(
      en,
      new RegExp(
        `  Marked resolved on GitHub without a record, with the line unchanged: record the decision with \`apontiq reply ${silent} --sha <sha>\` or \`apontiq reply ${silent} --refuse "<reason>"\` \\(a refusal counts once \`status\` runs with the classifier\\)\\.`,
      ),
    );
    const pt = (await run(RULE, ["status", "7"], "pt-BR")).out;
    assert.match(
      pt,
      new RegExp(
        `  Marcado como resolvido no GitHub sem registro, com a linha intacta: registre a decisão com \`apontiq reply ${silent} --sha <sha>\` ou \`apontiq reply ${silent} --refuse "<motivo>"\` \\(a recusa conta quando o \`status\` roda com o classificador\\)\\.`,
      ),
    );
    assert.equal(pt.match(/Marcado como resolvido no GitHub sem registro/g)!.length, 2);
  });

  it("lists it in resolve, with the flag in --json and the note in the brief", async () => {
    const json = JSON.parse((await run(RULE, ["resolve", "7", "--json"])).out);
    assert.equal(json.schemaVersion, 3);
    assert.deepEqual(
      json.items.map((item: { threads: Array<{ threadId: string; resolvedSilently: boolean }> }) => [item.threads[0]!.threadId, item.threads[0]!.resolvedSilently]),
      [
        ["T_SILENT", true],
        ["T_GHOST", true],
      ],
    );
    const en = (await run(RULE, ["resolve", "7"], "en")).out;
    assert.match(en, /Someone marked this thread resolved on GitHub without recording a decision, and the line did not change\./);
    const pt = (await run(RULE, ["resolve", "7"], "pt-BR")).out;
    assert.match(pt, /Alguém marcou esta thread como resolvida no GitHub sem registrar a decisão, e a linha não mudou\./);
  });

  it("keeps the rule out of a merged PR", async () => {
    const merged = { ...openPr(), state: "MERGED" as const, mergedAt: "2026-12-02T00:00:00Z" };
    const report = JSON.parse((await run(RULE, ["status", "7", "--json"], "pt-BR", merged)).out);
    assert.equal(report.summary.pending, 0);
    assert.ok(report.findings.every((finding: { resolvedSilently: boolean }) => !finding.resolvedSilently));
  });
});

describe("check.silentSevereResolve and check.severeResolvers in .apontiq.json", () => {
  it("default to pass and an empty list, and take valid values", () => {
    assert.deepEqual(parseConfig({}).check, { severeThemes: [], silentSevereResolve: "pass", severeResolvers: [] });
    assert.deepEqual(parseConfig({ check: { silentSevereResolve: "pending", severeResolvers: ["lead", "ana"] } }).check, {
      severeThemes: [],
      silentSevereResolve: "pending",
      severeResolvers: ["lead", "ana"],
    });
  });

  it("rejects an unknown value and a list that is not of logins, in both languages", () => {
    let error: unknown;
    try {
      parseConfig({ check: { silentSevereResolve: "talvez", severeResolvers: ["lead", 3] } });
    } catch (thrown) {
      error = thrown;
    }
    assert.equal(
      errorText(error, "en"),
      'Invalid .apontiq.json: "check.silentSevereResolve" must be "pass" or "pending"; "check.severeResolvers" must be a list of GitHub logins.',
    );
    assert.equal(
      errorText(error, "pt-BR"),
      '.apontiq.json inválido: "check.silentSevereResolve" precisa ser "pass" ou "pending"; "check.severeResolvers" precisa ser uma lista de logins do GitHub.',
    );
  });
});
