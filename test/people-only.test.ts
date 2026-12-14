import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Classification, Closure, PullRequest, ReviewThread } from "../src/domain/types.ts";
import { buildReport, toRows } from "../src/report/aggregate.ts";
import { renderScanHtml } from "../src/report/html.ts";
import { renderScanJson } from "../src/report/json.ts";
import { renderMarkdown } from "../src/report/markdown.ts";
import { comment, pullRequest, thread } from "./fixtures.ts";

interface Spec {
  pr: number;
  author: string;
  path: string;
  theme: string;
  closure: "corrigido" | "ignorado" | "alterado_sem_registro";
  line?: number;
  /** Minutes after the PR opened; an earlier finding on the same spot is the one repeated. */
  at?: number;
}

/** One thread per spec; `corrigido` comes from a SHA the PR author cites, so no verdict is needed. */
function build(specs: readonly Spec[], options: { graveThemes?: string[]; classify?: boolean } = {}) {
  const byPr = new Map<number, ReviewThread[]>();
  const classifications = new Map<string, Classification>();
  for (const [index, spec] of specs.entries()) {
    const createdAt = new Date(Date.parse("2026-11-01T12:00:00Z") + (spec.at ?? index) * 60_000).toISOString();
    const isBot = spec.author.endsWith("[bot]");
    const opening = comment(isBot ? spec.author.replace(/\[bot\]$/, "") : spec.author, `SECRET-COMMENT-TEXT ${index}`, { authorIsBot: isBot, createdAt });
    const comments = spec.closure === "corrigido" ? [opening, comment("dev", "feito em a1b2c3d")] : [opening];
    const t = thread(comments, { path: spec.path, line: spec.line ?? 10 + index * 100, isOutdated: spec.closure === "alterado_sem_registro" });
    byPr.set(spec.pr, [...(byPr.get(spec.pr) ?? []), t]);
    classifications.set(t.id, { theme: spec.theme, newLabel: null, verdict: spec.closure === "corrigido" ? "aceite" : "sem_resposta" });
  }
  const prs: PullRequest[] = [...byPr].map(([number, threads]) => pullRequest(number, threads, { author: "dev", url: `https://github.com/acme/api/pull/${number}` }));
  return buildReport({
    repo: "acme/api",
    since: new Date("2026-09-08T00:00:00Z"),
    until: new Date("2026-12-07T00:00:00Z"),
    prs,
    rows: toRows(prs, options.classify === false ? new Map() : classifications),
    classifiers: options.classify === false ? [] : ["claude-code:sonnet"],
    graveThemes: options.graveThemes,
  });
}

const peer = (pr: number, path: string, theme: string, closure: Spec["closure"] = "corrigido", extra: Partial<Spec> = {}): Spec => ({ pr, author: "bruno", path, theme, closure, ...extra });

/** app/billing: 4 peer fixes nobody else saw (one severe), 1 peer fix a bot also saw, 1 peer finding after a bot's. */
const BILLING: Spec[] = [
  peer(1, "app/billing/invoice.rb", "logica-incorreta"),
  peer(2, "app/billing/invoice.rb", "logica-incorreta"),
  peer(3, "app/billing/tax.rb", "query-incorreta"),
  peer(4, "app/billing/tax.rb", "autorizacao-tenant"),
  { pr: 5, author: "coderabbitai[bot]", path: "app/billing/charge.rb", theme: "erro-engolido", closure: "ignorado", line: 40, at: 1 },
  peer(5, "app/billing/charge.rb", "erro-engolido", "corrigido", { line: 42, at: 2 }),
  { pr: 6, author: "coderabbitai[bot]", path: "app/billing/charge.rb", theme: "sem-teto", closure: "ignorado", line: 70, at: 1 },
  peer(6, "app/billing/charge.rb", "sem-teto", "ignorado", { line: 71, at: 2 }),
];

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`## ${heading}`);
  assert.ok(start >= 0, `the report has the ${heading} section`);
  const end = markdown.indexOf("\n## ", start + 1);
  return markdown.slice(start, end < 0 ? undefined : end);
}

describe("where only people point it out", () => {
  it("counts, by path, the peer findings that changed the code and that no bot pointed out in the PR", () => {
    const report = build(BILLING);
    assert.deepEqual(report.peopleOnly, {
      entries: [{ prefix: "app/billing", peerChangedCode: 5, peopleOnly: 4, peopleOnlyGrave: 1, repeatedBot: 2 }],
      omitted: 0,
    });
  });

  it("shows a table in both languages, with the share of fixes only people found", () => {
    const report = build(BILLING);
    const en = section(renderMarkdown(report, "en"), "Where only people point it out");
    assert.match(en, /\| Path \| Peer findings that changed the code \| Only people \| Severe \| Repeated a bot \|/);
    assert.match(en, /\| `app\/billing\/` \| 5 \| 4 \(80%\) \| 1 \| 2 \|/);
    assert.match(en, /Only threads with a theme are compared: a bot finding the classifier left without one does not count as coverage\./);
    const pt = section(renderMarkdown(report, "pt-BR"), "Onde só as pessoas apontam");
    assert.match(pt, /\| Caminho \| Achados de colegas que mudaram o código \| Só pessoas \| Graves \| Repetiu um bot \|/);
    assert.match(pt, /\| `app\/billing\/` \| 5 \| 4 \(80%\) \| 1 \| 2 \|/);
    assert.match(pt, /Só as threads com tema entram na comparação: um achado de bot que o classificador deixou sem tema não conta como cobertura\./);
    assert.match(renderScanHtml(report, "en"), /<h2[^>]*>Where only people point it out<\/h2>/);
  });

  it("leaves out the PR author, the outro theme, root files and paths under the cut", () => {
    const report = build([
      ...[1, 2, 3, 4].map((pr) => ({ pr, author: "dev", path: "app/jobs/x.rb", theme: "logica-incorreta", closure: "corrigido" as const })),
      ...[1, 2, 3, 4].map((pr) => peer(pr, "app/mailers/x.rb", "outro")),
      ...[1, 2, 3, 4].map((pr) => peer(pr, "Gemfile", "logica-incorreta")),
      ...[1, 2].map((pr) => peer(pr, "app/views/x.erb", "logica-incorreta")),
      ...[1, 2, 3].map((pr) => peer(pr, "app/views/y.erb", "logica-incorreta", "ignorado")),
    ]);
    assert.deepEqual(report.peopleOnly.entries, []);
    assert.match(
      section(renderMarkdown(report, "en"), "Where only people point it out"),
      /No path has at least 3 peer findings that changed the code and that no bot pointed out\./,
    );
    assert.match(
      section(renderMarkdown(report, "pt-BR"), "Onde só as pessoas apontam"),
      /Nenhum caminho tem pelo menos 3 achados de colegas que mudaram o código e que nenhum bot apontou\./,
    );
  });

  it("keeps a path with a pipe in one table cell, in the markdown and in the HTML", () => {
    const report = build([1, 2, 3].map((pr) => peer(pr, "app/a|b/x.rb", "logica-incorreta")));
    assert.equal(report.peopleOnly.entries[0]!.prefix, "app/a|b");
    assert.match(section(renderMarkdown(report, "en"), "Where only people point it out"), /\| `app\/a\\\|b\/` \| 3 \| 3 \(100%\) \| 0 \| 0 \|/);
    assert.match(renderScanHtml(report, "en"), /<td><code>app\/a\|b\/<\/code><\/td>\s*<td[^>]*>3<\/td>/);
  });

  it("counts a change made without a record as a fix, as the scorecard does", () => {
    const report = build([1, 2, 3].map((pr) => peer(pr, "lib/tasks/x.rake", "log-metrica", "alterado_sem_registro")));
    assert.deepEqual(report.peopleOnly.entries.map((entry) => [entry.prefix, entry.peopleOnly]), [["lib/tasks", 3]]);
  });

  it("shows the 10 paths with the most and counts the rest, in both languages", () => {
    const dirs = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"];
    const report = build(dirs.flatMap((dir) => [1, 2, 3].map((pr) => peer(pr, `app/${dir}/x.rb`, "logica-incorreta"))));
    assert.equal(report.peopleOnly.entries.length, 10);
    assert.equal(report.peopleOnly.omitted, 2);
    assert.match(section(renderMarkdown(report, "en"), "Where only people point it out"), /… and 2 more above the cut\./);
    assert.match(section(renderMarkdown(report, "pt-BR"), "Onde só as pessoas apontam"), /… e mais 2 acima do corte\./);
  });

  it("puts the section and its percentage in the --json, with no comment text and no login", () => {
    const json = JSON.parse(renderScanJson(build(BILLING)));
    assert.deepEqual(json.peopleOnly.entries[0], { prefix: "app/billing", peerChangedCode: 5, peopleOnly: 4, peopleOnlyGrave: 1, repeatedBot: 2, percent: 80 });
    assert.doesNotMatch(JSON.stringify(json.peopleOnly), /SECRET-COMMENT-TEXT|bruno/);
    assert.doesNotMatch(section(renderMarkdown(build(BILLING), "en"), "Where only people point it out"), /SECRET-COMMENT-TEXT|bruno/);
  });

  it("says the section needs the classifier, and leaves it out when no peer reviewed", () => {
    const unclassified = renderMarkdown(build(BILLING, { classify: false }), "en");
    assert.match(section(unclassified, "Where only people point it out"), /Needs the themes: run `apontiq scan` without `--no-classify`\./);
    const pt = renderMarkdown(build(BILLING, { classify: false }), "pt-BR");
    assert.match(section(pt, "Onde só as pessoas apontam"), /Precisa dos temas: rode o `apontiq scan` sem `--no-classify`\./);
    const botsOnly = build([{ pr: 1, author: "coderabbitai[bot]", path: "app/a/x.rb", theme: "logica-incorreta", closure: "ignorado" }]);
    assert.doesNotMatch(renderMarkdown(botsOnly, "en"), /Where only people point it out/);
  });
});
