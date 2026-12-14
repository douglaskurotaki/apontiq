import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { BOT_CONFIG_LOG_ARGS, botConfigEffect, extractBotConfigChanges, type BotConfigChange } from "../src/domain/bot-config.ts";
import type { PullRequest, ReviewThread, ThreadComment } from "../src/domain/types.ts";
import type { Git } from "../src/git.ts";
import type { GraphQL } from "../src/github/graphql.ts";
import { runScan } from "../src/commands/scan.ts";
import { buildReport, toRows } from "../src/report/aggregate.ts";
import { buildBotConfigSection } from "../src/report/bot-config.ts";
import { renderScanHtml } from "../src/report/html.ts";
import { renderScanJson } from "../src/report/json.ts";
import { renderMarkdown } from "../src/report/markdown.ts";
import { createCache } from "../src/store/cache.ts";
import { comment, prNode, pullRequest, thread } from "./fixtures.ts";

const CODERABBIT_FILE = ".coderabbit/instructions/apontiq-app-models-nomeacao-estilo.md";
const COPILOT_FILE = ".github/instructions/review.instructions.md";

const LOG = `commit 1111111aaaaaaabbbbbbbcccccccdddddddeeee 2026-10-01T00:00:00Z

diff --git a/${CODERABBIT_FILE} b/${CODERABBIT_FILE}
new file mode 100644
index 0000000..1111111
--- /dev/null
+++ b/${CODERABBIT_FILE}
@@ -0,0 +1,6 @@
+---
+id: apontiq-app-models-nomeacao-estilo
+paths:
+  - "app/models/**"
+---
+In app/models, point out naming only when it is a defect.
commit 2222222aaaaaaabbbbbbbcccccccdddddddeeee 2026-10-15T00:00:00Z

diff --git a/${COPILOT_FILE} b/${COPILOT_FILE}
new file mode 100644
index 0000000..2222222
--- /dev/null
+++ b/${COPILOT_FILE}
@@ -0,0 +1,4 @@
+---
+applyTo: "lib/**,spec/**"
+---
+Skip style nits.
diff --git a/.github/instructions/agent.instructions.md b/.github/instructions/agent.instructions.md
new file mode 100644
index 0000000..2222223
--- /dev/null
+++ b/.github/instructions/agent.instructions.md
@@ -0,0 +1,5 @@
+---
+applyTo: "**"
+excludeAgent: "code-review"
+---
+Write the tests first.
diff --git a/.coderabbit/instructions/everywhere.md b/.coderabbit/instructions/everywhere.md
new file mode 100644
index 0000000..2222224
--- /dev/null
+++ b/.coderabbit/instructions/everywhere.md
@@ -0,0 +1 @@
+Be brief.
commit 3333333aaaaaaabbbbbbbcccccccdddddddeeee 2026-11-01T00:00:00Z

diff --git a/${CODERABBIT_FILE} b/${CODERABBIT_FILE}
index 1111111..3333333 100644
--- a/${CODERABBIT_FILE}
+++ b/${CODERABBIT_FILE}
@@ -1,6 +1,6 @@
 ---
 id: apontiq-app-models-nomeacao-estilo
 paths:
-  - "app/models/**"
+  - "app/services/**"
 ---
 In app/models, point out naming only when it is a defect.
commit 4444444aaaaaaabbbbbbbcccccccdddddddeeee 2026-11-20T00:00:00Z

diff --git a/${COPILOT_FILE} b/${COPILOT_FILE}
deleted file mode 100644
index 2222222..0000000
--- a/${COPILOT_FILE}
+++ /dev/null
@@ -1,4 +0,0 @@
----
-applyTo: "lib/**,spec/**"
----
-Skip style nits.
`;

const CHANGES: BotConfigChange[] = [
  { file: CODERABBIT_FILE, bot: "coderabbitai[bot]", sha: "1111111", at: "2026-10-01T00:00:00.000Z", change: "criado", globs: ["app/models/**"] },
  { file: COPILOT_FILE, bot: "copilot-pull-request-reviewer[bot]", sha: "2222222", at: "2026-10-15T00:00:00.000Z", change: "criado", globs: ["lib/**", "spec/**"] },
  { file: CODERABBIT_FILE, bot: "coderabbitai[bot]", sha: "3333333", at: "2026-11-01T00:00:00.000Z", change: "alterado", globs: ["app/models/**", "app/services/**"] },
  { file: COPILOT_FILE, bot: "copilot-pull-request-reviewer[bot]", sha: "4444444", at: "2026-11-20T00:00:00.000Z", change: "apagado", globs: ["lib/**", "spec/**"] },
];

describe("bot configuration changes in the git history", () => {
  it("reads when each CodeRabbit and Copilot review instruction came in, changed or went away, with its globs", () => {
    assert.deepEqual(extractBotConfigChanges(LOG), CHANGES);
  });

  it("keeps the instruction as it was through a diff with no content, such as a mode change", () => {
    const modeOnly = `commit 5555555aaaaaaabbbbbbbcccccccdddddddeeee 2026-11-25T00:00:00Z

diff --git a/${CODERABBIT_FILE} b/${CODERABBIT_FILE}
old mode 100644
new mode 100755
`;
    assert.deepEqual(extractBotConfigChanges(LOG + modeOnly), CHANGES);
  });

  it("reads only the instruction folders of CodeRabbit and Copilot, the whole files, from the repository root", () => {
    assert.ok(BOT_CONFIG_LOG_ARGS.includes(":(glob).coderabbit/instructions/**/*.md"));
    assert.ok(BOT_CONFIG_LOG_ARGS.includes(":(glob).github/instructions/**/*.instructions.md"));
    assert.ok(BOT_CONFIG_LOG_ARGS.includes("--unified=100000"));
    // Another branch's diff would otherwise stand in for the parent's state, and a merge would show no diff.
    assert.ok(BOT_CONFIG_LOG_ARGS.includes("--first-parent"));
    assert.ok(BOT_CONFIG_LOG_ARGS.includes("--diff-merges=first-parent"));
  });
});

const SINCE = "2026-06-01T00:00:00.000Z";
const UNTIL = "2026-12-01T00:00:00.000Z";

const at = (day: string) => `2026-${day}T12:00:00Z`;

describe("the effect of a bot configuration change", () => {
  const findings = [
    // Six CodeRabbit findings under app/models in the 60 days before 2026-10-01, five discarded.
    ...["08-10", "08-20", "09-01", "09-10", "09-20"].map((day) => ({ bot: "coderabbitai[bot]", path: "app/models/user.rb", at: at(day), discarded: true })),
    { bot: "coderabbitai[bot]", path: "app/models/account.rb", at: at("09-25"), discarded: false },
    // Two after it, one discarded.
    { bot: "coderabbitai[bot]", path: "app/models/user.rb", at: at("10-10"), discarded: true },
    { bot: "coderabbitai[bot]", path: "app/models/user.rb", at: at("10-12"), discarded: false },
    // Out of the measure: another path, another bot.
    { bot: "coderabbitai[bot]", path: "lib/tax.rb", at: at("09-15"), discarded: true },
    { bot: "copilot-pull-request-reviewer[bot]", path: "app/models/user.rb", at: at("09-15"), discarded: true },
  ];

  it("counts the bot's findings under the globs, and the discarded ones, in equal windows before and after", () => {
    const effect = botConfigEffect(CHANGES[0]!, findings, { since: SINCE, until: UNTIL });
    assert.deepEqual(effect, { windowDays: 60, before: { findings: 6, discarded: 5 }, after: { findings: 2, discarded: 1 }, enoughData: true });
  });

  it("shrinks both windows near the end of the scan and asks for enough findings only before", () => {
    const effect = botConfigEffect(CHANGES[2]!, findings, { since: SINCE, until: UNTIL });
    assert.equal(effect.windowDays, 30);
    assert.deepEqual(effect.before, { findings: 2, discarded: 1 });
    assert.equal(effect.enoughData, false);

    const quiet = botConfigEffect(CHANGES[0]!, findings.filter((finding) => Date.parse(finding.at) < Date.parse("2026-10-01")), { since: SINCE, until: UNTIL });
    assert.deepEqual(quiet.after, { findings: 0, discarded: 0 });
    assert.equal(quiet.enoughData, true, "a bot that went quiet after the change is the effect, not a lack of data");
  });
});

const bot = (login: string, createdAt: string): ThreadComment => comment(login, "SECRET-COMMENT-TEXT", { authorIsBot: true, createdAt });

function history(): PullRequest[] {
  const finding = (path: string, day: string, changed: boolean): ReviewThread => thread([bot("coderabbitai", at(day))], { path, isOutdated: changed });
  return [
    pullRequest(1, [
      ...["08-10", "08-20", "09-01", "09-10", "09-20"].map((day) => finding("app/models/user.rb", day, false)),
      finding("app/models/account.rb", "09-25", true),
    ]),
    pullRequest(2, [finding("app/models/user.rb", "10-10", false), finding("app/models/user.rb", "10-12", true)]),
  ];
}

function report() {
  const prs = history();
  const rows = toRows(prs, new Map());
  const base = buildReport({ repo: "acme/api", since: new Date(SINCE), until: new Date(UNTIL), prs, rows, classifiers: [] });
  return { ...base, botConfig: buildBotConfigSection({ available: true, changes: extractBotConfigChanges(LOG) }, { since: new Date(SINCE), until: new Date(UNTIL), rows }) };
}

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`## ${heading}`);
  assert.ok(start >= 0, `the report has the ${heading} section`);
  const end = markdown.indexOf("\n## ", start + 1);
  return markdown.slice(start, end < 0 ? undefined : end);
}

describe("bot configuration section of the scan", () => {
  it("lists each change of the window with the effect, or says the data is short, in both languages", () => {
    const full = report();
    const en = section(renderMarkdown(full, "en"), "Bot configuration changes");
    assert.match(en, /- `\.coderabbit\/instructions\/apontiq-app-models-nomeacao-estilo\.md` created on Oct 1, 2026 \(1111111\), for `coderabbitai\[bot\]` under `app\/models\/\*\*`: 6 findings before, 83% discarded; 2 after, 50% discarded, over 60 days before and after\./);
    assert.match(en, /- `\.github\/instructions\/review\.instructions\.md` removed on Nov 20, 2026 \(4444444\), for `copilot-pull-request-reviewer\[bot\]` under `lib\/\*\*`, `spec\/\*\*`: not enough findings before to measure \(0, at least 5\)\./);
    assert.match(en, /changed on Nov 1, 2026 \(3333333\).*not enough findings before to measure \(2, at least 5\)\./);
    assert.doesNotMatch(en, /SECRET/);

    const pt = section(renderMarkdown(full, "pt-BR"), "Mudanças na configuração dos bots");
    assert.match(pt, /- `\.coderabbit\/instructions\/apontiq-app-models-nomeacao-estilo\.md` criado em 01\/10\/2026 \(1111111\), para o `coderabbitai\[bot\]` em `app\/models\/\*\*`: 6 achados antes, 83% descartados; 2 depois, 50% descartados, em 60 dias antes e depois\./);
    assert.match(pt, /apagado em 20\/11\/2026 \(4444444\).*poucos achados antes para medir \(0, mínimo 5\)\./);
  });

  it("escapes control characters a file name or glob from the history carries, so the terminal shows them as text", () => {
    const full = report();
    const change = full.botConfig.available ? full.botConfig.changes[0]! : assert.fail("available");
    const tampered = { ...full, botConfig: { ...full.botConfig, changes: [{ ...change, file: ".coderabbit/instructions/a\u001b[2J.md", globs: ["src/**\u202e\n- forged"] }] } };
    const en = section(renderMarkdown(tampered, "en"), "Bot configuration changes");
    assert.doesNotMatch(en, /[\u001b\u202e]/);
    assert.match(en, /`\.coderabbit\/instructions\/a\\u001b\[2J\.md`/);
    assert.match(en, /`src\/\*\*\\u202e\\u000a- forged`/);
  });

  it("leaves out the changes outside the scan window", () => {
    const prs = history();
    const rows = toRows(prs, new Map());
    const section = buildBotConfigSection({ available: true, changes: extractBotConfigChanges(LOG) }, { since: new Date("2026-10-10T00:00:00Z"), until: new Date(UNTIL), rows });
    assert.ok(section.available);
    if (!section.available) return;
    assert.deepEqual(section.changes.map((change) => change.sha), ["2222222", "3333333", "4444444"]);
  });

  it("says so when the window has no change, or when the scan runs outside a clone", () => {
    const base = report();
    const none = { ...base, botConfig: buildBotConfigSection({ available: true, changes: [] }, { since: new Date(SINCE), until: new Date(UNTIL), rows: [] }) };
    assert.match(section(renderMarkdown(none, "en"), "Bot configuration changes"), /No change in the window to CodeRabbit's review instructions \(`\.coderabbit\/instructions\/`\) or Copilot's \(`\.github\/instructions\/`\)\./);
    assert.match(section(renderMarkdown(none, "pt-BR"), "Mudanças na configuração dos bots"), /Nenhuma mudança na janela/);

    const away = { ...base, botConfig: buildBotConfigSection({ available: false, reason: "no-local-clone", repo: "acme/api" }, { since: new Date(SINCE), until: new Date(UNTIL), rows: [] }) };
    assert.match(section(renderMarkdown(away, "en"), "Bot configuration changes"), /run the scan inside a local clone of acme\/api/);
    assert.match(section(renderMarkdown(away, "pt-BR"), "Mudanças na configuração dos bots"), /rode o scan dentro de um clone local de acme\/api/);
  });

  it("goes into the JSON and the HTML report", () => {
    const full = report();
    const json = JSON.parse(renderScanJson(full));
    assert.equal(json.botConfig.changes[0].effect.before.percent, 83);
    assert.equal(json.botConfig.changes[0].change, "criado");
    assert.match(renderScanHtml(full, "en"), /Bot configuration changes/);
  });
});

describe("the scan reads the bot configuration history inside a clone", () => {
  function fakeGit(shallow = false): Git & { calls: string[][] } {
    const calls: string[][] = [];
    const run = (async (args: string[]): Promise<string> => {
      calls.push(args);
      if (args.includes("--is-shallow-repository")) return shallow ? "true\n" : "false\n";
      if (args[0] === "rev-parse") return "/work/api";
      if (args[0] === "remote") return "git@github.com:acme/api.git";
      if (args.includes(":(glob).coderabbit/instructions/**/*.md")) return LOG;
      if (args.includes("log")) return "";
      throw new Error(`unexpected git ${args.join(" ")}`);
    }) as unknown as Git & { calls: string[][] };
    run.calls = calls;
    return run;
  }

  it("puts the section in the report, with no network and no model for it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-bot-config-"));
    try {
      const graphql = (async () => ({ repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [prNode(1, "2026-11-01T00:00:00Z")] } } })) as unknown as GraphQL;
      const git = fakeGit();
      const report = await runScan(
        { repo: { owner: "acme", name: "api" }, since: new Date(SINCE), until: new Date(UNTIL), batchSize: 50, concurrency: 1, reclassify: false },
        { graphql, classifier: null, cache: createCache(dir), log: () => {}, language: "en", rules: { git, cwd: "/work/api", classifier: null } },
      );
      assert.ok(git.calls.some((args) => args.join(" ") === BOT_CONFIG_LOG_ARGS.join(" ")));
      assert.equal(report.botConfig?.available, true);
      if (!report.botConfig?.available) return;
      assert.equal(report.botConfig.changes.length, 4);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("does not measure in a shallow clone, whose oldest commit shows every instruction as created", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-bot-config-"));
    try {
      const graphql = (async () => ({ repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [prNode(1, "2026-11-01T00:00:00Z")] } } })) as unknown as GraphQL;
      const git = fakeGit(true);
      const report = await runScan(
        { repo: { owner: "acme", name: "api" }, since: new Date(SINCE), until: new Date(UNTIL), batchSize: 50, concurrency: 1, reclassify: false },
        { graphql, classifier: null, cache: createCache(dir), log: () => {}, language: "en", rules: { git, cwd: "/work/api", classifier: null } },
      );
      assert.deepEqual(report.botConfig, { available: false, reason: "shallow-clone", root: "/work/api" });
      assert.ok(!git.calls.some((args) => args.join(" ") === BOT_CONFIG_LOG_ARGS.join(" ")));
      assert.match(section(renderMarkdown(report, "en"), "Bot configuration changes"), /The clone in \/work\/api has a shallow history.*`git fetch --unshallow`/);
      assert.match(section(renderMarkdown(report, "pt-BR"), "Mudanças na configuração dos bots"), /O clone em \/work\/api tem histórico raso.*`git fetch --unshallow`/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
