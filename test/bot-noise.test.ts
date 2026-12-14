import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Classification, Closure, PullRequest, ReviewThread, ThreadComment } from "../src/domain/types.ts";
import { buildReport, toRows } from "../src/report/aggregate.ts";
import { renderScanJson } from "../src/report/json.ts";
import { renderMarkdown } from "../src/report/markdown.ts";
import { comment, pullRequest, thread } from "./fixtures.ts";

const bot = (login: string, body: string): ThreadComment => comment(login, body, { authorIsBot: true });

interface Spec {
  author: string;
  path: string;
  theme: string;
  closure: Closure;
  /** A fix the PR author proved with a SHA, on a thread whose cached verdict went stale. */
  shaWithoutVerdict?: boolean;
  /** A bot and a person both replied, and the cache entry predates the verdict over people's replies. */
  withoutPeopleVerdict?: boolean;
}

/** One thread per spec, each reaching `closure` without the classifier deciding anything else. */
function build(specs: readonly Spec[], options: { graveThemes?: string[]; classify?: boolean } = {}) {
  const threads: ReviewThread[] = [];
  const classifications = new Map<string, Classification>();
  for (const [index, spec] of specs.entries()) {
    const opening = spec.author.endsWith("[bot]") ? bot(spec.author.replace(/\[bot\]$/, ""), `SECRET-COMMENT-TEXT ${index}`) : comment(spec.author, `SECRET-COMMENT-TEXT ${index}`);
    const reply = comment("dev", spec.shaWithoutVerdict ? "corrigido em a1b2c3d" : spec.closure === "corrigido" ? "feito" : "não vou mudar");
    const replies = spec.withoutPeopleVerdict ? [bot("coderabbitai", "follow-up"), reply] : [reply];
    const comments = spec.closure === "corrigido" || spec.closure === "recusado" ? [opening, ...replies] : [opening];
    const t = thread(comments, {
      path: spec.path,
      isResolved: spec.closure === "resolvido_sem_registro",
      isOutdated: spec.closure === "alterado_sem_registro",
    });
    threads.push(t);
    const verdict = spec.closure === "corrigido" ? "aceite" : spec.closure === "recusado" ? "recusa" : "sem_resposta";
    classifications.set(t.id, { theme: spec.theme, newLabel: null, verdict, ...(spec.shaWithoutVerdict && { staleVerdict: true }) });
  }
  const prs: PullRequest[] = [pullRequest(7, threads, { author: "dev" })];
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

const many = (count: number, spec: Spec): Spec[] => Array.from({ length: count }, () => spec);

/** 10 CodeRabbit findings on naming in app/models: 9 discarded in three ways, 1 fixed. */
const NOISY: Spec[] = [
  ...many(4, { author: "coderabbitai[bot]", path: "app/models/user.rb", theme: "nomeacao-estilo", closure: "recusado" }),
  ...many(3, { author: "coderabbitai[bot]", path: "app/models/user.rb", theme: "nomeacao-estilo", closure: "ignorado" }),
  ...many(2, { author: "coderabbitai[bot]", path: "app/models/account.rb", theme: "nomeacao-estilo", closure: "resolvido_sem_registro" }),
  { author: "coderabbitai[bot]", path: "app/models/user.rb", theme: "nomeacao-estilo", closure: "corrigido" },
];

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`## ${heading}`);
  assert.ok(start >= 0, `the report has the ${heading} section`);
  const end = markdown.indexOf("\n## ", start + 1);
  return markdown.slice(start, end < 0 ? undefined : end);
}

describe("bot noise by path", () => {
  it("points at a bot the team discards in one path and theme, with the instruction for CodeRabbit", () => {
    const report = build(NOISY);
    assert.deepEqual(report.botNoise, {
      entries: [{ bot: "coderabbitai[bot]", prefix: "app/models", glob: "app/models/**", name: "apontiq-app-models-nomeacao-estilo", theme: "nomeacao-estilo", findings: 10, discarded: 9, accepted: 1 }],
      omitted: 0,
    });

    const en = section(renderMarkdown(report, "en"), "Bot noise by path");
    assert.match(en, /### `coderabbitai\[bot\]`: `nomeacao-estilo` in `app\/models\/`\n\nThe team discarded 9 of 10 findings \(the code changed in 1\)\./);
    assert.match(en, /`\.coderabbit\/instructions\/apontiq-app-models-nomeacao-estilo\.md`/);
    assert.match(en, /`reviews\.path_instructions`/);
    assert.match(
      en,
      /```markdown\n---\nid: apontiq-app-models-nomeacao-estilo\npaths:\n  - "app\/models\/\*\*"\n---\nIn `app\/models\/\*\*`, the team discarded 9 of 10 comments about naming, style, readability, dead code in the review history from Sep 8, 2026 to Dec 7, 2026\. Point out this kind of issue here only when it is a defect, not a preference, and keep pointing out anything about security, secrets or customer data\.\n```/,
    );

    const pt = section(renderMarkdown(report, "pt-BR"), "Ruído dos bots por caminho");
    assert.match(pt, /### `coderabbitai\[bot\]`: `nomeacao-estilo` em `app\/models\/`\n\nO time descartou 9 de 10 achados \(o código mudou em 1\)\./);
    assert.match(pt, /Em `app\/models\/\*\*`, o time descartou 9 de 10 comentários sobre nome, estilo, legibilidade, código morto no histórico de review de 08\/09\/2026 a 07\/12\/2026\. Aponte este tipo de problema aqui só quando for um defeito, não uma preferência, e continue apontando qualquer coisa sobre segurança, segredos ou dados de clientes\./);
  });

  it("gives Copilot an instructions file for code review only, and another bot just the instruction", () => {
    const report = build([
      ...many(5, { author: "copilot-pull-request-reviewer[bot]", path: "db/migrate/x.rb", theme: "migration-schema", closure: "ignorado" }),
      ...many(5, { author: "sourcery-ai[bot]", path: "lib/tasks/x.rake", theme: "log-metrica", closure: "recusado" }),
    ]);
    const en = section(renderMarkdown(report, "en"), "Bot noise by path");
    assert.match(en, /`\.github\/instructions\/apontiq-db-migrate-migration-schema\.instructions\.md`/);
    assert.match(en, /```markdown\n---\napplyTo: "db\/migrate\/\*\*"\nexcludeAgent: "cloud-agent"\n---\nIn `db\/migrate\/\*\*`, the team discarded 5 of 5 comments about /);
    const sourcery = en.slice(en.indexOf("### `sourcery-ai[bot]`"));
    assert.match(sourcery, /Put this instruction in the bot's configuration, for the files under `lib\/tasks\/\*\*`:\n\n```text\nIn `lib\/tasks\/\*\*`, the team discarded 5 of 5 comments about /);
    assert.doesNotMatch(sourcery, /\.coderabbit|\.github\/instructions/);

    const pt = section(renderMarkdown(report, "pt-BR"), "Ruído dos bots por caminho");
    assert.match(pt, /Para o code review do Copilot, em `\.github\/instructions\/apontiq-db-migrate-migration-schema\.instructions\.md`:/);
    assert.match(pt, /```markdown\n---\napplyTo: "db\/migrate\/\*\*"\nexcludeAgent: "cloud-agent"\n---\nEm `db\/migrate\/\*\*`, o time descartou 5 de 5 comentários sobre /);
    assert.match(pt, /Ponha esta instrução na configuração do bot, para os arquivos em `lib\/tasks\/\*\*`:\n\n```text\nEm `lib\/tasks\/\*\*`, o time descartou 5 de 5 comentários sobre /);
  });

  it("shows the 10 most discarded and counts the rest, in both languages", () => {
    const dirs = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"];
    const report = build(dirs.map((dir) => many(5, { author: "coderabbitai[bot]", path: `app/${dir}/x.rb`, theme: "nomeacao-estilo", closure: "ignorado" })).flat());
    assert.equal(report.botNoise.entries.length, 10);
    assert.equal(report.botNoise.omitted, 2);
    assert.match(section(renderMarkdown(report, "en"), "Bot noise by path"), /… and 2 more above the cut\./);
    assert.match(section(renderMarkdown(report, "pt-BR"), "Ruído dos bots por caminho"), /… e mais 2 acima do corte\./);
  });

  it("never suggests silencing a severe theme, from the taxonomy or from graveThemes", () => {
    const report = build(
      [
        ...many(10, { author: "coderabbitai[bot]", path: "app/graphql/types/x.rb", theme: "autorizacao-tenant", closure: "ignorado" }),
        ...many(10, { author: "coderabbitai[bot]", path: "db/migrate/x.rb", theme: "migration-schema", closure: "ignorado" }),
      ],
      { graveThemes: ["migration-schema"] },
    );
    assert.deepEqual(report.botNoise.entries, []);
  });

  it("leaves out people, the outro theme, root files and what stays under the cut", () => {
    const report = build([
      ...many(10, { author: "bruno", path: "app/models/x.rb", theme: "nomeacao-estilo", closure: "recusado" }),
      ...many(10, { author: "dev", path: "app/models/x.rb", theme: "nomeacao-estilo", closure: "ignorado" }),
      ...many(10, { author: "coderabbitai[bot]", path: "app/jobs/x.rb", theme: "outro", closure: "ignorado" }),
      ...many(10, { author: "coderabbitai[bot]", path: "Gemfile", theme: "nomeacao-estilo", closure: "ignorado" }),
      ...many(4, { author: "coderabbitai[bot]", path: "app/views/x.erb", theme: "nomeacao-estilo", closure: "ignorado" }),
      ...many(3, { author: "coderabbitai[bot]", path: "app/mailers/x.rb", theme: "nomeacao-estilo", closure: "ignorado" }),
      ...many(2, { author: "coderabbitai[bot]", path: "app/mailers/x.rb", theme: "nomeacao-estilo", closure: "alterado_sem_registro" }),
    ]);
    assert.deepEqual(report.botNoise.entries, []);
    assert.match(section(renderMarkdown(report, "en"), "Bot noise by path"), /No bot is discarded above the cut \(at least 5 findings in the same path and theme, at most 20% of them changing the code\)\./);
    assert.match(section(renderMarkdown(report, "pt-BR"), "Ruído dos bots por caminho"), /Nenhum bot é descartado acima do corte \(pelo menos 5 achados no mesmo caminho e tema, no máximo 20% deles mudando o código\)\./);
  });

  it("counts a fix proven by a SHA even when the thread has no current verdict, as the scorecard does", () => {
    const report = build([
      ...many(5, { author: "coderabbitai[bot]", path: "app/models/x.rb", theme: "nomeacao-estilo", closure: "ignorado" }),
      ...many(5, { author: "coderabbitai[bot]", path: "app/models/x.rb", theme: "nomeacao-estilo", closure: "corrigido", shaWithoutVerdict: true }),
    ]);
    assert.equal(report.reviewerScorecard.find((score) => score.reviewer === "coderabbitai[bot]")!.closure.corrigido, 5);
    assert.deepEqual(report.botNoise.entries, []);
  });

  it("leaves out a thread whose verdict over people's replies is missing, as the scorecard does", () => {
    const report = build(many(5, { author: "coderabbitai[bot]", path: "app/models/x.rb", theme: "nomeacao-estilo", closure: "recusado", withoutPeopleVerdict: true }));
    assert.equal(report.reviewerScorecard.find((score) => score.reviewer === "coderabbitai[bot]")!.closure.repliedWithoutVerdict, 5);
    assert.deepEqual(report.botNoise.entries, []);
  });

  it("keeps the review comment text out of the section and of the --json", () => {
    const report = build(NOISY);
    assert.doesNotMatch(section(renderMarkdown(report, "en"), "Bot noise by path"), /SECRET-COMMENT-TEXT/);
    const json = JSON.parse(renderScanJson(report));
    assert.deepEqual(json.botNoise, report.botNoise);
    assert.doesNotMatch(JSON.stringify(json.botNoise), /SECRET-COMMENT-TEXT/);
  });

  it("says the section needs the classifier when the threads have no theme", () => {
    const markdown = renderMarkdown(build(NOISY, { classify: false }), "en");
    assert.match(section(markdown, "Bot noise by path"), /Needs the themes: run `apontiq scan` without `--no-classify`\./);
    const pt = renderMarkdown(build(NOISY, { classify: false }), "pt-BR");
    assert.match(section(pt, "Ruído dos bots por caminho"), /Precisa dos temas: rode o `apontiq scan` sem `--no-classify`\./);
  });
});
