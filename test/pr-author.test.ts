import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attributionLines, prAuthor, reviewerProduct } from "../src/domain/pr-author.ts";
import type { PullRequest, ReviewThread, ThreadComment } from "../src/domain/types.ts";
import { MERGED_PRS_QUERY, toPullRequest } from "../src/github/pull-requests.ts";
import { buildReport, toRows } from "../src/report/aggregate.ts";
import { renderScanHtml } from "../src/report/html.ts";
import { renderScanJson } from "../src/report/json.ts";
import { renderMarkdown } from "../src/report/markdown.ts";
import { comment, prNode, pullRequest, thread } from "./fixtures.ts";

const CLAUDE_TRAILER = "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>";
const CLAUDE_FOOTER = "🤖 Generated with [Claude Code](https://claude.com/claude-code)";
const COPILOT_TRAILER = "Co-authored-by: copilot-swe-agent[bot] <198982749+Copilot@users.noreply.github.com>";

const human = (author: string, commitAttributions: string[] = []) => ({ author, authorIsBot: false, commitAttributions });
const botAuthor = (author: string) => ({ author, authorIsBot: true, commitAttributions: [] });

describe("who wrote the PR", () => {
  it("tells a person's PR from an agent's by the author bot or a commit's attribution", () => {
    assert.deepEqual(prAuthor(human("ana")), { kind: "pessoa", products: [] });
    assert.deepEqual(prAuthor(human("ana", [CLAUDE_TRAILER])), { kind: "agente", products: ["claude"] });
    assert.deepEqual(prAuthor(human("ana", [CLAUDE_FOOTER])), { kind: "agente", products: ["claude"] });
    assert.deepEqual(prAuthor(human("ana", [COPILOT_TRAILER])), { kind: "agente", products: ["copilot"] });
    assert.deepEqual(prAuthor(botAuthor("copilot-swe-agent")), { kind: "agente", products: ["copilot"] });
    assert.deepEqual(prAuthor(botAuthor("claude")), { kind: "agente", products: ["claude"] });
  });

  it("keeps every agent product a PR shows, the author's first", () => {
    assert.deepEqual(prAuthor({ author: "copilot-swe-agent", authorIsBot: true, commitAttributions: [CLAUDE_TRAILER] }), { kind: "agente", products: ["copilot", "claude"] });
    assert.deepEqual(prAuthor(human("ana", [CLAUDE_TRAILER, COPILOT_TRAILER, CLAUDE_FOOTER])), { kind: "agente", products: ["claude", "copilot"] });
  });

  it("counts a PR with two agents in each product and in each same-product slice", () => {
    const prs = [pullRequest(1, [finding(reviewerBot("copilot-pull-request-reviewer"), true)], human("ana", [CLAUDE_TRAILER, COPILOT_TRAILER]))];
    const { byPrAuthor } = build(prs);
    assert.deepEqual(byPrAuthor.agentProducts, [{ product: "claude", pullRequests: 1 }, { product: "copilot", pullRequests: 1 }]);
    assert.deepEqual(byPrAuthor.rows[0]!.sameProduct, { findings: 1, prs: 1, changedCode: 1 });
  });

  it("counts the other bots as automation and a co-author person as nothing", () => {
    assert.deepEqual(prAuthor(botAuthor("dependabot")), { kind: "automacao", products: [] });
    assert.deepEqual(prAuthor(botAuthor("renovate")), { kind: "automacao", products: [] });
    assert.deepEqual(prAuthor(human("ana", ["Co-authored-by: Bruno <bruno@acme.dev>"])), { kind: "pessoa", products: [] });
    assert.deepEqual(prAuthor(human("claude")), { kind: "pessoa", products: [] }, "a user named claude is not the bot");
  });

  it("knows nothing of a PR read before the author's type was kept", () => {
    assert.equal(prAuthor({ author: "ana" }), null);
    assert.equal(prAuthor({ author: "ana", authorIsBot: false }), null);
  });

  it("maps a reviewer bot to its agent's product", () => {
    assert.equal(reviewerProduct("claude[bot]"), "claude");
    assert.equal(reviewerProduct("copilot-pull-request-reviewer[bot]"), "copilot");
    assert.equal(reviewerProduct("coderabbitai[bot]"), null);
  });

  it("keeps only the attribution lines of a commit message", () => {
    const message = ["Fix the invoice total", "", "Body with SECRET-COMMIT-TEXT.", "", CLAUDE_FOOTER, "", CLAUDE_TRAILER, "Claude-Session: https://claude.ai/code/session_x"].join("\n");
    assert.deepEqual(attributionLines(message), [CLAUDE_FOOTER, CLAUDE_TRAILER]);
    assert.deepEqual(attributionLines("Fix\n\nCo-authored-by: Bruno <bruno@acme.dev>"), ["Co-authored-by: Bruno <bruno@acme.dev>"]);
    assert.deepEqual(attributionLines("Fix"), []);
  });

  it("leaves out lines that only mention an attribution, which could carry the message's text", () => {
    const message = [
      "Fix the parser generated with protoc for the billing client",
      "Co-authored-by: see the PR description",
      "Co-authored-by: Bruno <bruno@acme.dev> and the SECRET-COMMIT-TEXT",
      `🤖 Generated with ${"x".repeat(200)}`,
    ].join("\n");
    assert.deepEqual(attributionLines(message), []);
  });
});

describe("the scan reads who wrote each PR", () => {
  it("asks for the commit messages and keeps the author's type and the attribution lines, not the message", () => {
    assert.match(MERGED_PRS_QUERY, /commit \{ oid message /);
    const node = prNode(7, "2026-11-01T00:00:00Z");
    node.author = { login: "copilot-swe-agent", __typename: "Bot" };
    node.commits.nodes = [
      { commit: { oid: "A1B2C3D4E5F60718293A4B5C6D7E8F9012345678", message: `Add login\n\nSECRET-COMMIT-TEXT\n\n${COPILOT_TRAILER}`, author: { user: { login: "ana" } } } },
      { commit: { oid: "B1B2C3D4E5F60718293A4B5C6D7E8F9012345678", message: `Fix test\n\n${COPILOT_TRAILER}`, author: { user: { login: "ana" } } } },
    ];
    const pr = toPullRequest(node);
    assert.equal(pr.authorIsBot, true);
    assert.deepEqual(pr.commitAttributions, [COPILOT_TRAILER]);
    assert.doesNotMatch(JSON.stringify(pr), /SECRET-COMMIT-TEXT/);
  });
});

const reviewerBot = (login: string): ThreadComment => comment(login, "SECRET-COMMENT-TEXT", { authorIsBot: true });

/** A finding that changed the code (the line went outdated) or that nobody acted on. */
function finding(opening: ThreadComment, changed: boolean): ReviewThread {
  return thread([opening], { isOutdated: changed });
}

const coderabbit = () => reviewerBot("coderabbitai");
const claudeReview = () => reviewerBot("claude");
const peer = () => comment("bruno", "SECRET-COMMENT-TEXT");

function history(): PullRequest[] {
  return [
    // People's PRs: CodeRabbit 2 findings (1 changed), the peer 1 (changed).
    pullRequest(1, [finding(coderabbit(), true), finding(coderabbit(), false), finding(peer(), true)], human("ana")),
    pullRequest(2, [], human("carla")),
    // Claude's PR: CodeRabbit 1 (changed), Claude's reviewer 2 (none changed).
    pullRequest(3, [finding(coderabbit(), true), finding(claudeReview(), false), finding(claudeReview(), false)], human("ana", [CLAUDE_TRAILER])),
    // Copilot's PR: Claude's reviewer 1 (changed), the peer 1 (not changed).
    pullRequest(4, [finding(claudeReview(), true), finding(peer(), false)], botAuthor("copilot-swe-agent")),
    // Automation and an old cache entry stay out of the cut.
    pullRequest(5, [finding(coderabbit(), false)], botAuthor("dependabot")),
    pullRequest(6, [finding(coderabbit(), false)], { author: "ana" }),
  ];
}

function build(prs: PullRequest[] = history()) {
  return buildReport({ repo: "acme/api", since: new Date("2026-09-08T00:00:00Z"), until: new Date("2026-12-07T00:00:00Z"), prs, rows: toRows(prs, new Map()), classifiers: [] });
}

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`## ${heading}`);
  assert.ok(start >= 0, `the report has the ${heading} section`);
  const end = markdown.indexOf("\n## ", start + 1);
  return markdown.slice(start, end < 0 ? undefined : end);
}

describe("scorecard by PR author", () => {
  it("counts the PRs by author type and each reviewer's findings on people's and agents' PRs", () => {
    const { byPrAuthor } = build();
    assert.deepEqual(byPrAuthor.pullRequests, { pessoa: 2, agente: 2, automacao: 1 });
    assert.equal(byPrAuthor.withoutAuthorKind, 1);
    assert.deepEqual(byPrAuthor.agentProducts, [{ product: "claude", pullRequests: 1 }, { product: "copilot", pullRequests: 1 }]);
    const rows = new Map(byPrAuthor.rows.map((row) => [row.reviewer ?? row.kind, row]));
    assert.deepEqual(rows.get("coderabbitai[bot]"), {
      reviewer: "coderabbitai[bot]",
      kind: "bot",
      product: null,
      pessoa: { findings: 2, prs: 1, changedCode: 1 },
      agente: { findings: 1, prs: 1, changedCode: 1 },
      sameProduct: null,
    });
    assert.deepEqual(rows.get("claude[bot]"), {
      reviewer: "claude[bot]",
      kind: "bot",
      product: "claude",
      pessoa: { findings: 0, prs: 0, changedCode: 0 },
      agente: { findings: 3, prs: 2, changedCode: 1 },
      sameProduct: { findings: 2, prs: 1, changedCode: 0 },
    });
    assert.deepEqual(rows.get("peer"), {
      reviewer: null,
      kind: "peer",
      product: null,
      pessoa: { findings: 1, prs: 1, changedCode: 1 },
      agente: { findings: 1, prs: 1, changedCode: 0 },
      sameProduct: null,
    });
  });

  it("writes the section in both languages, as an estimate from declared signals and without people's names", () => {
    const report = build();
    const en = section(renderMarkdown(report, "en"), "Scorecard by PR author");
    assert.match(en, /The signals are declared, not verified, so the split is an estimate: squash merges and removed trailers hide part of the agents, and a trailer written by hand counts as an agent's\./);
    assert.match(en, /PRs in the window: 2 by people, 2 with an agent \(claude 1, copilot 1\), 1 by automation\./);
    assert.match(en, /1 PR was read before Apontiq kept who wrote it: `apontiq scan --refresh` reads it again\./);
    assert.match(en, /\| `claude\[bot\]` \| 0 \| — \| 3 \| 33% \| 2 \| 0% \|/);
    assert.match(en, /\| `coderabbitai\[bot\]` \| 2 \| 50% \| 1 \| 100% \| — \| — \|/);
    assert.match(en, /\| Peers \| 1 \| 100% \| 1 \| 0% \| — \| — \|/);
    assert.doesNotMatch(en, /\bana\b|\bcarla\b|\bbruno\b|SECRET/);

    const pt = section(renderMarkdown(report, "pt-BR"), "Placar por autor do PR");
    assert.match(pt, /PRs na janela: 2 de pessoas, 2 com agente \(claude 1, copilot 1\), 1 de automação\./);
    assert.match(pt, /1 PR foi lido antes de o Apontiq guardar quem o escreveu: `apontiq scan --refresh` o lê de novo\./);
    assert.match(pt, /\| Colegas \| 1 \| 100% \| 1 \| 0% \| — \| — \|/);
  });

  it("says so when no PR of the window has an agent's signal", () => {
    const prs = [pullRequest(1, [finding(coderabbit(), true)], human("ana"))];
    const report = build(prs);
    const en = section(renderMarkdown(report, "en"), "Scorecard by PR author");
    assert.match(en, /No PR of the window has an agent's signal/);
    assert.doesNotMatch(en, /\| Reviewer \|/);
    assert.match(section(renderMarkdown(report, "pt-BR"), "Placar por autor do PR"), /Nenhum PR da janela tem sinal de agente/);
  });

  it("only asks for a refresh when no PR knows who wrote it", () => {
    const prs = [pullRequest(1, [finding(coderabbit(), true)], { author: "ana" })];
    const en = section(renderMarkdown(build(prs), "en"), "Scorecard by PR author");
    assert.match(en, /1 PR was read before Apontiq kept who wrote it/);
    assert.doesNotMatch(en, /PRs in the window:|No PR of the window/);
  });

  it("goes into the JSON and the HTML report", () => {
    const report = build();
    const json = JSON.parse(renderScanJson(report));
    assert.deepEqual(json.byPrAuthor.pullRequests, { pessoa: 2, agente: 2, automacao: 1 });
    assert.equal(json.byPrAuthor.rows.find((row: { reviewer: string | null }) => row.reviewer === "claude[bot]").sameProduct.percent, 0);
    assert.match(renderScanHtml(report, "en"), /Scorecard by PR author/);
  });
});
