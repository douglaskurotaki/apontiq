import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildReport, pathPrefix, pathPriors, toRows, type FindingRow } from "../src/report/aggregate.ts";
import { messagesFor } from "../src/i18n/language.ts";
import { renderScanJson } from "../src/report/json.ts";
import { percent, prefixText, renderMarkdown } from "../src/report/markdown.ts";
import type { Classification } from "../src/domain/types.ts";
import type { TeamRuleReport } from "../src/report/team-rules.ts";
import { comment, pullRequest, thread } from "./fixtures.ts";

function row(path: string, theme: string | null, overrides: Partial<FindingRow> = {}): FindingRow {
  return {
    pr: 1,
    prUrl: "u",
    threadUrl: "t",
    path,
    line: 10,
    openedAt: "2026-11-01T12:00:00Z",
    kind: "bot",
    reviewer: "coderabbitai",
    outdated: false,
    closure: "ignored",
    closureWithoutBotReplies: "ignored",
    hasVerdict: theme !== null,
    repliedWithoutVerdict: false,
    repliedWithoutPeopleVerdict: false,
    theme,
    newLabel: null,
    prAuthor: null,
    ...overrides,
  };
}

describe("pathPrefix", () => {
  it("cuts the directory to the given depth", () => {
    assert.equal(pathPrefix("app/graphql/types/user/x.rb", 3), "app/graphql/types");
    assert.equal(pathPrefix("db/migrate/2026_add.rb", 3), "db/migrate");
    assert.equal(pathPrefix("Gemfile", 3), "(root)");
  });

  it("shows the root in the language of the reader", () => {
    assert.equal(prefixText(pathPrefix("Gemfile", 3), "en"), "(root)");
    assert.equal(prefixText(pathPrefix("Gemfile", 3), "pt-BR"), "(raiz)");
    assert.equal(prefixText("db/migrate", "pt-BR"), "db/migrate");
  });
});

describe("pathPriors", () => {
  it("keeps themes over-represented under a path, with enough support", () => {
    const rows = [
      ...Array.from({ length: 8 }, () => row("db/migrate/a.rb", "schema-migration")),
      ...Array.from({ length: 2 }, () => row("db/migrate/a.rb", "naming-style")),
      ...Array.from({ length: 30 }, () => row("app/models/a.rb", "naming-style")),
      ...Array.from({ length: 10 }, () => row("app/models/a.rb", "incorrect-logic")),
    ];
    const priors = pathPriors(rows);
    assert.equal(priors.length, 1);
    assert.equal(priors[0]!.prefix, "db/migrate");
    assert.equal(priors[0]!.theme, "schema-migration");
    assert.equal(priors[0]!.share, 0.8);
    assert.equal(priors[0]!.lift, 0.8 / (8 / 50));
  });

  it("skips small paths and unclassified rows", () => {
    assert.deepEqual(pathPriors(Array.from({ length: 9 }, () => row("db/migrate/a.rb", "schema-migration"))), []);
    assert.deepEqual(pathPriors([row("db/migrate/a.rb", null)]), []);
  });
});

describe("buildReport + renderMarkdown", () => {
  const ignoredSevere = thread([comment("coderabbitai", "vaza entre tenants", { authorIsBot: true })], { path: "app/graphql/mutations/x.rb" });
  const fixed = thread([comment("bruno", "N+1"), comment("ana", "feito em a1b2c3d")]);
  const refused = thread([comment("ana", "nome ruim"), comment("ana", "mantive, é o termo do domínio")]);
  const unclassified = thread([comment("bruno", "?")], { isResolved: true });
  const prs = [pullRequest(7, [ignoredSevere, fixed]), pullRequest(8, [refused, unclassified]), pullRequest(9, [])];
  const classifications = new Map<string, Classification>([
    [ignoredSevere.id, { theme: "tenant-authorization", newLabel: null, verdict: "no_reply" }],
    [fixed.id, { theme: "n-plus-1", newLabel: null, verdict: "ambiguous" }],
    [refused.id, { theme: "other", newLabel: "termo-dominio", verdict: "refused" }],
  ]);
  const report = buildReport({
    repo: "acme/api",
    since: new Date("2026-06-06T00:00:00Z"),
    until: new Date("2026-12-06T00:00:00Z"),
    prs,
    rows: toRows(prs, classifications),
    classifiers: ["claude-code:sonnet"],
  });

  it("counts closure per reviewer kind", () => {
    assert.equal(report.threads, 4);
    assert.equal(report.classified, 3);
    assert.equal(report.pullRequestsWithThreads, 2);
    assert.deepEqual(
      { ...report.closure },
      { total: 4, fixed: 1, refused: 1, resolved_without_record: 1, changed_without_record: 0, ignored: 1, repliedWithoutVerdict: 0 },
    );
    assert.equal(report.closureByKind.bot.ignored, 1);
    assert.equal(report.closureByKind.peer.fixed, 1);
    assert.equal(report.closureByKind.self.refused, 1);
  });

  it("flags severe findings left ignored and collects new labels", () => {
    assert.deepEqual(report.severeIgnored, { threads: 1, severeThreads: 1, prs: [{ number: 7, url: "https://github.com/acme/api/pull/7" }] });
    assert.deepEqual(report.newLabels, [{ label: "termo-dominio", threads: 1 }]);
    assert.equal(report.themes.find((theme) => theme.theme === "tenant-authorization")?.severe, true);
  });

  it("renders the sections in pt-BR", () => {
    const markdown = renderMarkdown(report, "pt-BR");
    assert.match(markdown, /^# Diagnóstico de review: acme\/api/);
    assert.match(markdown, /PRs mergeados criados de 06\/06\/2026 a 06\/12\/2026/);
    assert.match(markdown, /\| Classificadas \| 3, com claude-code:sonnet \|/);
    assert.match(markdown, /\| \*\*Total\*\* \| 4 \| 25% \| 25% \| 25% \| 0% \| 25% \|/);
    assert.match(markdown, /\*\*Achados graves ignorados:\*\* 1 de 1 \(100%\), em 1 PR: \[#7\]/);
    assert.match(markdown, /\| tenant-authorization \(grave\) \| 1 \|/);
    assert.match(markdown, /`termo-dominio` \(1\)/);
    assert.match(markdown, /Nenhum caminho com volume suficiente/);
  });

  it("stops after closure when nothing is classified", () => {
    const bare = buildReport({ repo: "acme/api", since: new Date(), until: new Date(), prs, rows: toRows(prs, new Map()), classifiers: [] });
    const markdown = renderMarkdown(bare, "pt-BR");
    assert.match(markdown, /Sem classificação/);
    assert.doesNotMatch(markdown, /## Temas/);
  });

  it("says the window has no review threads instead of blaming --no-classify", () => {
    const quiet = [pullRequest(9, [])];
    const empty = buildReport({ repo: "acme/api", since: new Date(), until: new Date(), prs: quiet, rows: toRows(quiet, new Map()), classifiers: [] });
    const markdown = renderMarkdown(empty, "pt-BR");
    assert.match(markdown, /Nenhuma thread de review/);
    assert.doesNotMatch(markdown, /--no-classify/);
  });
});

describe("renderMarkdown: Regras do time", () => {
  const base = buildReport({ repo: "acme/api", since: new Date("2026-01-01"), until: new Date("2026-12-01"), prs: [], rows: [], classifiers: [] });
  const rule = (overrides: Partial<TeamRuleReport>): TeamRuleReport => ({
    text: "Toda classe nova tem spec espelho.",
    file: "AGENTS.md",
    sha: "4444444",
    addedAt: "2026-06-01T00:00:00.000Z",
    removedAt: null,
    removedSha: null,
    fileDeleted: false,
    paths: [],
    currentPaths: [],
    theme: "missing-test-file",
    newLabel: null,
    classified: true,
    effect: null,
    ...overrides,
  });
  const enough = {
    windowDays: 60,
    before: { threads: 20, themeThreads: 2, share: 0.1 },
    after: { threads: 20, themeThreads: 5, share: 0.25 },
    enoughData: true,
  };

  it("adds the section last, with the before/after evidence per rule", () => {
    const markdown = renderMarkdown({
      ...base,
      teamRules: {
        available: true,
        windowDays: 60,
        minThreads: 20,
        rules: [
          rule({ effect: enough }),
          rule({ text: "Rode npm test antes de abrir PR.", theme: null }),
          rule({ text: "Sem N+1 em resolver.", theme: "n-plus-1", removedAt: "2026-09-10T00:00:00.000Z", effect: { ...enough, enoughData: false } }),
        ],
        deletedFiles: [],
        unclassifiedInWindow: 0,
      },
    }, "pt-BR");
    const section = markdown.slice(markdown.indexOf("## Regras do time"));
    assert.ok(markdown.indexOf("## Regras do time") > markdown.indexOf("## Fechamento"));
    assert.match(section, /3 regras \(1 removida depois\), 2 ligadas a um tema/);
    assert.match(section, /pelo menos 20 threads classificadas em cada janela/);
    assert.match(section, /- A regra "Toda classe nova tem spec espelho\." entrou em 01\/06\/2026 \(AGENTS\.md, 4444444\); o tema missing-test-file passou de 10% \(2 de 20 threads\) para 25% \(5 de 20\), em 60 dias antes e depois\./);
    assert.doesNotMatch(section, /Sem N\+1/);
    assert.match(section, /1 regra ligada a tema ficou de fora por falta de threads/);
  });

  it("groups removals caused by a deleted rules file, and counts only in-window rules as missing a theme", () => {
    const gone = (text: string) => rule({ text, removedAt: "2026-09-30T00:00:00.000Z", removedSha: "9999999", fileDeleted: true, theme: null, classified: false });
    const markdown = renderMarkdown({
      ...base,
      teamRules: {
        available: true,
        windowDays: 60,
        minThreads: 20,
        rules: [gone("a regra um"), gone("a regra dois")],
        deletedFiles: [{ file: "AGENTS.md", removedAt: "2026-09-30T00:00:00.000Z", rules: 2 }],
        unclassifiedInWindow: 0,
      },
    }, "pt-BR");
    assert.match(markdown, /- AGENTS\.md removido em 30\/09\/2026: 2 regras/);
    assert.doesNotMatch(markdown, /sem tema/);
  });

  it("says when no rule has enough data", () => {
    const markdown = renderMarkdown({ ...base, teamRules: { available: true, windowDays: 60, minThreads: 20, rules: [rule({ effect: { ...enough, enoughData: false } })], deletedFiles: [], unclassifiedInWindow: 0 } }, "pt-BR");
    assert.match(markdown, /Nenhuma regra com dados suficientes: cada janela precisa de pelo menos 20 threads classificadas/);
  });

  it("explains when the history is not available or has no rules", () => {
    assert.match(renderMarkdown({ ...base, teamRules: { available: false, reason: "no-local-clone", repo: "acme/api" } }, "pt-BR"), /## Regras do time\n\n_As Regras do time vêm do histórico git [^\n]*: rode o scan dentro de um clone local de acme\/api\._/);
    assert.match(renderMarkdown({ ...base, teamRules: { available: true, windowDays: 60, minThreads: 20, rules: [], deletedFiles: [], unclassifiedInWindow: 0 } }, "pt-BR"), /Nenhuma regra encontrada no histórico/);
    assert.doesNotMatch(renderMarkdown(base, "pt-BR"), /Regras do time/);
  });
});

describe("buildReport + renderMarkdown: threads without a verdict", () => {
  const bot = (login: string, body: string) => comment(login, body, { authorIsBot: true });
  const personReplied = thread([bot("coderabbitai", "falta validar a entrada"), comment("ana", "boa, ajustei")]);
  const botReplied = thread([bot("coderabbitai", "nome ruim"), bot("coderabbitai", "Addressed in commit 1234567"), bot("github-actions", "Corrigido.")]);
  const fixedBySha = thread([comment("bruno", "N+1"), comment("ana", "feito em a1b2c3d")]);
  const silent = thread([comment("bruno", "log faltando")]);
  const all = [personReplied, botReplied, fixedBySha, silent];
  const classifications = new Map<string, Classification>([
    [personReplied.id, { theme: "input-validation", newLabel: null, verdict: "ambiguous", peopleVerdict: "ambiguous" }],
    [botReplied.id, { theme: "naming-style", newLabel: null, verdict: "no_reply", peopleVerdict: "no_reply" }],
    [fixedBySha.id, { theme: "n-plus-1", newLabel: null, verdict: "ambiguous" }],
    [silent.id, { theme: "logging-metrics", newLabel: null, verdict: "no_reply" }],
  ]);
  const window = { since: new Date("2026-06-06T00:00:00Z"), until: new Date("2026-12-06T00:00:00Z") };
  const build = (threads: typeof all, classified: ReadonlyMap<string, Classification> = new Map()) => {
    const prs = [pullRequest(7, threads)];
    return buildReport({ repo: "acme/api", ...window, prs, rows: toRows(prs, classified), classifiers: classified.size > 0 ? ["claude-code:sonnet"] : [] });
  };
  const header = "| Revisor | Threads | Corrigido | Recusado | Resolvido sem registro | Alterado sem registro | Sem resposta | Com resposta, sem veredito |";

  it("puts a person's reply without a SHA in replied, no verdict, not in no reply", () => {
    const report = build([personReplied]);
    assert.equal(report.closure.ignored, 1);
    assert.equal(report.closure.repliedWithoutVerdict, 1);
    assert.equal(report.closureByKind.bot.repliedWithoutVerdict, 1);
    const markdown = renderMarkdown(report, "pt-BR");
    assert.ok(markdown.includes(`${header}\n`), markdown);
    assert.match(markdown, /\| \*\*Total\*\* \| 1 \| 0% \| 0% \| 0% \| 0% \| 0% \| 100% \|\n/);
  });

  it("leaves a thread only bots replied to in no reply", () => {
    const report = build([botReplied]);
    assert.equal(report.closure.ignored, 1);
    assert.equal(report.closure.repliedWithoutVerdict, 0);
    const markdown = renderMarkdown(report, "pt-BR");
    assert.ok(markdown.includes(`${header}\n`), markdown);
    assert.match(markdown, /\| \*\*Total\*\* \| 1 \| 0% \| 0% \| 0% \| 0% \| 100% \| 0% \|\n/);
  });

  it("splits each reviewer kind and the reviewer scorecard the same way", () => {
    const report = build(all);
    assert.deepEqual(
      { ...report.closure },
      { total: 4, fixed: 1, refused: 0, resolved_without_record: 0, changed_without_record: 0, ignored: 3, repliedWithoutVerdict: 1 },
    );
    const markdown = renderMarkdown(report, "pt-BR");
    assert.match(markdown, /\| Bot \| 2 \| 0% \| 0% \| 0% \| 0% \| 50% \| 50% \|\n\| Colega \| 2 \| 50% \| 0% \| 0% \| 0% \| 50% \| 0% \|\n/);
    const coderabbit = report.reviewerScorecard.find((score) => score.reviewer === "coderabbitai[bot]");
    assert.equal(coderabbit?.closure.repliedWithoutVerdict, 1);
    assert.match(markdown, /\| Alterado sem registro \| Sem resposta \| Com resposta, sem veredito \| Mudou o código \|/);
    assert.match(markdown, /\| `coderabbitai\[bot\]` \| 2 \| 1 \| 0% \| 0% \| 0% \| 0% \| 0% \| 50% \| 50% \| 0% \|/);
  });

  it("says at the top, before the closure, that without a classifier only a cited SHA counts as fixed", () => {
    const markdown = renderMarkdown(build(all), "pt-BR");
    const line = "**Sem classificador:** o Corrigido só conta a resposta em que o autor do PR ou de um commit cita o SHA de um commit do PR.";
    assert.ok(markdown.includes(`\n\n${line}`), markdown);
    assert.ok(markdown.indexOf(line) < markdown.indexOf("## Fechamento"));
    assert.doesNotMatch(markdown, /threads sem classificação: nas que têm resposta sem SHA/);

    const partial = renderMarkdown(build(all, new Map([[silent.id, classifications.get(silent.id)!]])), "pt-BR");
    assert.match(partial, /\*\*3 de 4 threads sem veredito do classificador:\*\* nelas, o Corrigido só conta a resposta/);
  });

  it("renders the split in English", () => {
    const markdown = renderMarkdown(build(all), "en");
    assert.match(markdown, /\*\*Without a classifier:\*\* Fixed counts only a reply in which the author of the PR or of a commit cites the SHA of a PR commit\./);
    assert.match(markdown, /\| Reviewer \| Threads \| Fixed \| Refused \| Resolved without a record \| Changed without a record \| No reply \| Replied, no verdict \|\n/);
    assert.match(markdown, /\*\*No reply\*\*: [^\n]*\*\*Replied, no verdict\*\*: /);
  });

  it("changes nothing in the report when every thread has a verdict", () => {
    const report = build(all, classifications);
    assert.equal(report.closure.repliedWithoutVerdict, 0);
    assert.equal(report.closure.ignored, 3);
    assert.ok(report.reviewerScorecard.every((score) => score.closure.repliedWithoutVerdict === 0));
    const markdown = renderMarkdown(report, "pt-BR");
    assert.ok(markdown.includes("| Revisor | Threads | Corrigido | Recusado | Resolvido sem registro | Alterado sem registro | Ignorado |\n"), markdown);
    assert.match(markdown, /Estado de cada achado no merge\. \*\*Ignorado\*\*: nenhuma resposta com decisão, thread não resolvida e código intocado\.\n/);
    assert.match(markdown, /\| Alterado sem registro \| Ignorado \| Mudou o código \|/);
    assert.equal(report.withoutVerdict, 0);
    assert.doesNotMatch(markdown, /Sem classificador|sem veredito do classificador|Sem resposta|Com resposta, sem veredito/);
  });
});

describe("percent", () => {
  it("uses one decimal below 10% and a pt-BR comma", () => {
    assert.equal(percent(1, 30, "pt-BR"), "3,3%");
    assert.equal(percent(1, 3, "pt-BR"), "33%");
    assert.equal(percent(0, 0, "pt-BR"), "—");
  });
});

describe("scan JSON and Markdown percentage parity", () => {
  it("rounds a 10-of-16 share to 63% in both formats and keeps the exact JSON share", () => {
    const report = buildReport({
      repo: "acme/api", since: new Date("2026-06-01"), until: new Date("2026-12-10"), prs: [], classifiers: [],
      rows: [
        ...Array.from({ length: 10 }, () => row("src/a.ts", "naming-style")),
        ...Array.from({ length: 6 }, () => row("src/b.ts", "incorrect-logic", { closure: "fixed", closureWithoutBotReplies: "fixed" })),
      ],
    });
    const json = JSON.parse(renderScanJson(report));
    assert.equal(json.themes[0].share, 0.625);
    assert.equal(json.themes[0].percent, 63);
    assert.equal(json.closure.ignored, 10, "the counts stay as they were");
    assert.equal(json.closurePercentages.ignored, 63);
    assert.equal(json.closurePercentages.fixed, 38);
    assert.equal(json.closureByKindPercentages.peer.ignored, null, "no sample");
    assert.equal(json.reviewerScorecard[0].percentages.ignored, 63);
    assert.equal(json.reviewerScorecard[0].percentages.changedCode, 38);
    for (const language of ["en", "pt-BR"] as const) {
      const markdown = renderMarkdown(report, language);
      assert.match(markdown, /\| naming-style \| 10 \| 63% \|/);
      assert.match(markdown, /\| \*\*Total\*\* \| 16 \| 38% \| 0% \| 0% \| 0% \| 63% \|/);
    }
  });

  it("keeps one decimal below 10% in both formats", () => {
    const report = buildReport({
      repo: "acme/api", since: new Date("2026-06-01"), until: new Date("2026-12-10"), prs: [], classifiers: [],
      rows: [row("src/a.ts", "naming-style", { closure: "fixed" }), ...Array.from({ length: 29 }, () => row("src/a.ts", "naming-style"))],
    });
    assert.equal(JSON.parse(renderScanJson(report)).closurePercentages.fixed, 3.3);
    assert.match(renderMarkdown(report, "en"), /\| \*\*Total\*\* \| 30 \| 3\.3% \|/);
    assert.match(renderMarkdown(report, "pt-BR"), /\| \*\*Total\*\* \| 30 \| 3,3% \|/);
  });
});

describe("scan JSON percentages when Ignored is split", () => {
  it("gives the no-reply and replied-without-verdict shares the markdown shows", () => {
    const report = buildReport({
      repo: "acme/api", since: new Date("2026-06-01"), until: new Date("2026-12-10"), prs: [], classifiers: [],
      rows: [
        ...Array.from({ length: 10 }, () => row("src/a.ts", null, { repliedWithoutVerdict: true, repliedWithoutPeopleVerdict: true })),
        ...Array.from({ length: 6 }, () => row("src/b.ts", null)),
      ],
    });
    const json = JSON.parse(renderScanJson(report));
    assert.equal(json.closure.repliedWithoutVerdict, 10);
    assert.deepEqual([json.closurePercentages.ignored, json.closurePercentages.repliedWithoutVerdict, json.closurePercentages.noReply], [100, 63, 38]);
    assert.deepEqual([json.closureByKindPercentages.bot.repliedWithoutVerdict, json.closureByKindPercentages.bot.noReply], [63, 38]);
    assert.equal(json.closureByKindPercentages.peer.noReply, null, "no sample");
    const score = json.reviewerScorecard[0].percentages;
    assert.deepEqual([score.ignored, score.repliedWithoutVerdict, score.noReply], [100, 63, 38]);
    for (const language of ["en", "pt-BR"] as const) {
      const markdown = renderMarkdown(report, language);
      assert.match(markdown, /\| \*\*Total\*\* \| 16 \| 0% \| 0% \| 0% \| 0% \| 38% \| 63% \|/);
      assert.match(markdown, /\| `coderabbitai\[bot\]` \| 16 \| 1 \| 0% \| 0% \| 0% \| 0% \| 0% \| 38% \| 63% \| 0% \|/);
    }
  });

  it("gives the repeats and unique shares of the scorecard", () => {
    const report = buildReport({
      repo: "acme/api", since: new Date("2026-06-01"), until: new Date("2026-12-10"), prs: [], classifiers: [],
      rows: Array.from({ length: 16 }, () => row("src/a.ts", "naming-style")),
    });
    const score = { ...report.reviewerScorecard[0]!, repeats: 10, unique: 6 };
    const json = JSON.parse(renderScanJson({ ...report, reviewerScorecard: [score] }));
    assert.deepEqual([json.reviewerScorecard[0].percentages.repeats, json.reviewerScorecard[0].percentages.unique], [63, 38]);
    assert.match(renderMarkdown({ ...report, reviewerScorecard: [score] }, "en"), /\| 63% \| 38% \|\n/);
  });
});

describe("scan progress line without a date", () => {
  it("leaves the date out in both languages when no PR read is inside the window", () => {
    assert.equal(messagesFor("en").scan.readBack(1, null), "1 PR read");
    assert.equal(messagesFor("pt-BR").scan.readBack(1, null), "1 PR lido");
    assert.equal(messagesFor("en").scan.readBack(2, "2026-11-10"), "2 PRs read (oldest: 2026-11-10)");
    assert.equal(messagesFor("pt-BR").scan.readBack(2, "2026-11-10"), "2 PRs lidos (mais antigo: 2026-11-10)");
  });
});
