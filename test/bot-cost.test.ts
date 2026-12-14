import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseConfig } from "../src/config.ts";
import type { BotPrice } from "../src/domain/bot-cost.ts";
import type { PullRequest, ReviewThread, ThreadComment } from "../src/domain/types.ts";
import { errorText } from "../src/i18n/localized-error.ts";
import { buildReport, toRows } from "../src/report/aggregate.ts";
import { renderScanHtml } from "../src/report/html.ts";
import { renderScanJson } from "../src/report/json.ts";
import { renderMarkdown } from "../src/report/markdown.ts";
import { comment, pullRequest, thread } from "./fixtures.ts";

const bot = (login: string, at: string): ThreadComment => comment(login, "SECRET-COMMENT-TEXT", { authorIsBot: true, createdAt: at });

/** A bot finding that changed the code (the line went outdated) or that nobody acted on. */
function finding(login: string, at: string, changed: boolean): ReviewThread {
  return thread([bot(login, at)], { isOutdated: changed });
}

const SINCE = new Date("2026-06-08T00:00:00Z");
const UNTIL = new Date("2026-12-07T00:00:00Z");

/**
 * CodeRabbit: 4 PRs, 8 findings, 2 changed the code, first finding on 2026-09-08 (90 days before the end).
 * Copilot: 1 PR, 2 findings, none changed the code.
 */
function history(): PullRequest[] {
  return [
    pullRequest(1, [finding("coderabbitai", "2026-09-08T00:00:00Z", true), finding("coderabbitai", "2026-09-08T01:00:00Z", false)]),
    pullRequest(2, [finding("coderabbitai", "2026-10-01T00:00:00Z", true), finding("coderabbitai", "2026-10-01T01:00:00Z", false)]),
    pullRequest(3, [finding("coderabbitai", "2026-11-01T00:00:00Z", false), finding("coderabbitai", "2026-11-01T01:00:00Z", false)]),
    pullRequest(4, [
      finding("coderabbitai", "2026-11-20T00:00:00Z", false),
      finding("coderabbitai", "2026-11-20T01:00:00Z", false),
      finding("copilot-pull-request-reviewer", "2026-11-20T02:00:00Z", false),
      finding("copilot-pull-request-reviewer", "2026-11-20T03:00:00Z", false),
    ]),
    pullRequest(5, [thread([comment("bruno", "SECRET-COMMENT-TEXT")])]),
  ];
}

function build(costs?: Record<string, BotPrice>) {
  const prs = history();
  return buildReport({ repo: "acme/api", since: SINCE, until: UNTIL, prs, rows: toRows(prs, new Map()), classifiers: [], ...(costs && { costs }) });
}

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`## ${heading}`);
  assert.ok(start >= 0, `the report has the ${heading} section`);
  const end = markdown.indexOf("\n## ", start + 1);
  return markdown.slice(start, end < 0 ? undefined : end);
}

describe("cost per finding that changed the code, by bot", () => {
  it("counts the PRs each bot reviewed, its findings per PR and the ones that changed the code, without a price", () => {
    const report = build();
    assert.deepEqual(report.botCosts, {
      configured: false,
      unmatched: [],
      entries: [
        { bot: "coderabbitai[bot]", prs: 4, findings: 8, findingsPerPr: 2, changedCode: 2, price: null, months: null, cost: null, costPerChangedCode: null },
        { bot: "copilot-pull-request-reviewer[bot]", prs: 1, findings: 2, findingsPerPr: 2, changedCode: 0, price: null, months: null, cost: null, costPerChangedCode: null },
      ],
    });

    const en = section(renderMarkdown(report, "en"), "Cost per finding that changed the code");
    assert.match(en, /\| `coderabbitai\[bot\]` \| 4 \| 2 \| 2 \(25%\) \| — \| — \| — \|/);
    assert.match(en, /No price in `\.apontiq\.json`: add `"costs": \{ "coderabbitai\[bot\]": \{ "perPullRequest": 1\.18 \} \}`/);
    assert.doesNotMatch(en, /SECRET-COMMENT-TEXT/);

    const pt = section(renderMarkdown(report, "pt-BR"), "Custo por achado que mudou o código");
    assert.match(pt, /\| `coderabbitai\[bot\]` \| 4 \| 2 \| 2 \(25%\) \| — \| — \| — \|/);
    assert.match(pt, /Sem preço no `\.apontiq\.json`/);
  });

  it("divides a price per PR by the findings that changed the code", () => {
    const report = build({ coderabbitai: { perPullRequest: 1.5 } });
    const [coderabbit, copilot] = report.botCosts.entries;
    assert.deepEqual(coderabbit, {
      bot: "coderabbitai[bot]",
      prs: 4,
      findings: 8,
      findingsPerPr: 2,
      changedCode: 2,
      price: { perPullRequest: 1.5 },
      months: null,
      cost: 6,
      costPerChangedCode: 3,
    });
    assert.equal(copilot!.price, null, "a bot without a price keeps only the counts");

    const en = section(renderMarkdown(report, "en"), "Cost per finding that changed the code");
    assert.match(en, /\| `coderabbitai\[bot\]` \| 4 \| 2 \| 2 \(25%\) \| 1\.5 per PR \| 6 \| 3 \|/);
    assert.doesNotMatch(en, /No price in/);
    const pt = section(renderMarkdown(report, "pt-BR"), "Custo por achado que mudou o código");
    assert.match(pt, /\| `coderabbitai\[bot\]` \| 4 \| 2 \| 2 \(25%\) \| 1,5 por PR \| 6 \| 3 \|/);
  });

  it("charges a monthly price from the bot's first finding in the window to its end", () => {
    const report = build({ "CodeRabbitAI[bot]": { perMonth: 30 } });
    const coderabbit = report.botCosts.entries[0]!;
    // 2026-09-08 to 2026-12-07 is 90 days: 90 / (365.25 / 12) months.
    const months = 90 / (365.25 / 12);
    assert.ok(Math.abs(coderabbit.months! - months) < 1e-9);
    assert.ok(Math.abs(coderabbit.cost! - 30 * months) < 1e-9);
    assert.ok(Math.abs(coderabbit.costPerChangedCode! - (30 * months) / 2) < 1e-9);

    const en = section(renderMarkdown(report, "en"), "Cost per finding that changed the code");
    assert.match(en, /\| `coderabbitai\[bot\]` \| 4 \| 2 \| 2 \(25%\) \| 30 per month \| 88\.71 \(3 months\) \| 44\.35 \|/);
    const pt = section(renderMarkdown(report, "pt-BR"), "Custo por achado que mudou o código");
    assert.match(pt, /\| 30 por mês \| 88,71 \(3 meses\) \| 44,35 \|/);
  });

  it("counts a monthly price from the window's start when the bot was already on before it", () => {
    const prs = [pullRequest(1, [finding("coderabbitai", "2026-01-01T00:00:00Z", true)])];
    const report = buildReport({ repo: "acme/api", since: new Date("2026-11-07T00:00:00Z"), until: UNTIL, prs, rows: toRows(prs, new Map()), classifiers: [], costs: { coderabbitai: { perMonth: 30 } } });
    assert.ok(Math.abs(report.botCosts.entries[0]!.months! - 30 / (365.25 / 12)) < 1e-9);
  });

  it("shows the cost without dividing by zero when no finding changed the code", () => {
    const report = build({ "copilot-pull-request-reviewer": { perPullRequest: 0.19 } });
    const copilot = report.botCosts.entries[1]!;
    assert.equal(copilot.cost, 0.19);
    assert.equal(copilot.costPerChangedCode, null);
    const en = section(renderMarkdown(report, "en"), "Cost per finding that changed the code");
    assert.match(en, /\| `copilot-pull-request-reviewer\[bot\]` \| 1 \| 2 \| 0 \(0%\) \| 0\.19 per PR \| 0\.19 \| — \|/);
  });

  it("names the prices in costs that match no bot of the window", () => {
    const report = build({ coderabit: { perPullRequest: 1 } });
    assert.deepEqual(report.botCosts.unmatched, ["coderabit"]);
    const en = section(renderMarkdown(report, "en"), "Cost per finding that changed the code");
    assert.match(en, /No bot of the window matches these logins of `costs`: `coderabit`\./);
    const pt = section(renderMarkdown(report, "pt-BR"), "Custo por achado que mudou o código");
    assert.match(pt, /Nenhum bot da janela tem estes logins de `costs`: `coderabit`\./);
  });

  it("goes into the JSON and the HTML report", () => {
    const report = build({ coderabbitai: { perPullRequest: 1.5 } });
    const json = JSON.parse(renderScanJson(report));
    assert.equal(json.botCosts.entries[0].costPerChangedCode, 3);
    assert.equal(json.botCosts.entries[0].changedCodePercent, 25);
    assert.match(renderScanHtml(report, "en"), /Cost per finding that changed the code/);
  });

  it("names the prices in costs even when no bot opened a finding in the window", () => {
    const prs = [pullRequest(5, [thread([comment("bruno", "x")])])];
    const report = buildReport({ repo: "acme/api", since: SINCE, until: UNTIL, prs, rows: toRows(prs, new Map()), classifiers: [], costs: { coderabit: { perMonth: 30 } } });
    const en = section(renderMarkdown(report, "en"), "Cost per finding that changed the code");
    assert.match(en, /No bot of the window matches these logins of `costs`: `coderabit`\./);
    assert.doesNotMatch(en, /\| Bot \|/);
    assert.match(section(renderMarkdown(report, "pt-BR"), "Custo por achado que mudou o código"), /Nenhum bot da janela tem estes logins de `costs`: `coderabit`\./);
  });

  it("leaves the section out when no bot opened a finding", () => {
    const prs = [pullRequest(5, [thread([comment("bruno", "x")])])];
    const report = buildReport({ repo: "acme/api", since: SINCE, until: UNTIL, prs, rows: toRows(prs, new Map()), classifiers: [] });
    assert.deepEqual(report.botCosts.entries, []);
    assert.doesNotMatch(renderMarkdown(report, "en"), /Cost per finding/);
  });
});

describe("costs in .apontiq.json", () => {
  it("accepts a price per PR or per month for each login", () => {
    assert.equal(parseConfig({}).costs, undefined);
    assert.deepEqual(parseConfig({ costs: { "coderabbitai[bot]": { perMonth: 30 }, " copilot-pull-request-reviewer ": { perPullRequest: 1.18 } } }).costs, {
      "coderabbitai[bot]": { perMonth: 30 },
      "copilot-pull-request-reviewer": { perPullRequest: 1.18 },
    });
  });

  it("rejects a price that is not one positive number per PR or per month, in both languages", () => {
    const invalid = [
      { costs: [] },
      { costs: { coderabbitai: 30 } },
      { costs: { coderabbitai: {} } },
      { costs: { coderabbitai: { perPullRequest: 1, perMonth: 30 } } },
      { costs: { coderabbitai: { perPullRequest: 0 } } },
      { costs: { coderabbitai: { perMonth: "30" } } },
      { costs: { coderabbitai: { perSeat: 30 } } },
      { costs: { " ": { perMonth: 30 } } },
      { costs: { "x`](https://evil.example)": { perMonth: 30 } } },
      { costs: { "coderabbitai bot": { perMonth: 30 } } },
    ];
    for (const raw of invalid) assert.throws(() => parseConfig(raw), JSON.stringify(raw));

    try {
      parseConfig({ costs: { coderabbitai: { perPullRequest: 0 } } });
      assert.fail("expected an error");
    } catch (error) {
      assert.match(errorText(error, "en"), /"costs\.coderabbitai" must be \{ "perPullRequest": <number> \} or \{ "perMonth": <number> \}, with a positive number/);
      assert.match(errorText(error, "pt-BR"), /"costs\.coderabbitai" precisa ser \{ "perPullRequest": <número> \} ou \{ "perMonth": <número> \}, com um número positivo/);
    }
  });

  it("rejects a key of costs that is not a GitHub login, which the report would write as text", () => {
    try {
      parseConfig({ costs: { "x`](https://evil.example)": { perMonth: 30 } } });
      assert.fail("expected an error");
    } catch (error) {
      assert.match(errorText(error, "en"), /"costs" has a key that is not a GitHub login: "x`\]\(https:\/\/evil\.example\)"/);
      assert.match(errorText(error, "pt-BR"), /"costs" tem uma chave que não é login do GitHub: "x`\]\(https:\/\/evil\.example\)"/);
    }
  });
});
