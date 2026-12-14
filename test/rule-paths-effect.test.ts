import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { globMatches } from "../src/domain/glob.ts";
import { extractRules, type ClassifiedTeamRule } from "../src/domain/team-rules.ts";
import { renderScanJson } from "../src/report/json.ts";
import { renderMarkdown } from "../src/report/markdown.ts";
import { buildReport, toRows } from "../src/report/aggregate.ts";
import { buildTeamRulesSection, type TeamRulesSection } from "../src/report/team-rules.ts";

describe("globMatches", () => {
  const cases: Array<[string, string, boolean]> = [
    ["app/graphql/**", "app/graphql/types/user.rb", true],
    ["app/graphql/**", "app/graphql/schema.rb", true],
    ["app/graphql/**", "app/graphqlx/schema.rb", false],
    ["app/graphql/**", "lib/app/graphql/x.rb", false],
    ["**/*.ts", "main.ts", true],
    ["**/*.ts", "src/deep/main.ts", true],
    ["**/*.ts", "src/main.tsx", false],
    ["src/**/test/*.ts", "src/test/a.ts", true],
    ["src/**/test/*.ts", "src/a/b/test/a.ts", true],
    ["src/*.ts", "src/main.ts", true],
    ["src/*.ts", "src/lib/main.ts", false],
    ["src/?.ts", "src/a.ts", true],
    ["src/?.ts", "src/ab.ts", false],
    ["src/**/*.{ts,tsx}", "src/ui/button.tsx", true],
    ["src/**/*.{ts,tsx}", "src/ui/button.js", false],
    ["{app,lib}/**", "lib/x.rb", true],
    ["./app/models/*.rb", "app/models/user.rb", true],
    ["app/models/user.rb", "app/models/user.rb", true],
    ["app/(models)+/*.rb", "app/models/user.rb", false],
    ["app/(models)+/*.rb", "app/(models)+/user.rb", true],
  ];
  for (const [glob, path, expected] of cases) {
    it(`${expected ? "matches" : "does not match"} ${path} with ${glob}`, () => assert.equal(globMatches(path, glob), expected));
  }
});

/** A `git log -p` of a rules file shown whole, as `RULE_LOG_ARGS` asks for. */
function commit(sha: string, date: string, file: string, lines: Array<[" " | "+", string]>): string {
  return [`commit ${sha.padEnd(40, "a")} ${date}`, "", `diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`, `@@ -1 +1,${lines.length} @@`, ...lines.map(([mark, text]) => `${mark}${text}`), ""].join("\n");
}

describe("extractRules with paths", () => {
  it("reads the paths of a .claude/rules file as they were in the commit that added the rule", () => {
    const log = [
      commit("1111111", "2026-03-01T00:00:00Z", ".claude/rules/api.md", [
        ["+", "---"],
        ["+", "paths:"],
        ["+", '  - "app/graphql/**"'],
        ["+", "  - app/controllers/api/**"],
        ["+", "---"],
        ["+", "- Scope every query by the current tenant."],
      ]),
      commit("2222222", "2026-04-01T00:00:00Z", ".claude/rules/api.md", [
        ["+", "---"],
        ["+", 'paths: ["lib/**", "src/**/*.{ts,tsx}"]'],
        ["+", "---"],
        [" ", "- Scope every query by the current tenant."],
        ["+", "- Paginate every list endpoint with a cap."],
      ]),
      commit("3333333", "2026-05-01T00:00:00Z", ".claude/rules/models.md", [
        ["+", "---"],
        ["+", "paths: app/models/**"],
        ["+", "---"],
        ["+", "- Every model keeps its validations in the model."],
      ]),
      commit("4444444", "2026-05-02T00:00:00Z", "CLAUDE.md", [
        ["+", "---"],
        ["+", "paths:"],
        ["+", "  - app/**"],
        ["+", "---"],
        ["+", "- Never log the request body in production."],
      ]),
      commit("5555555", "2026-05-03T00:00:00Z", ".claude/rules/general.md", [["+", "- Name tests after the behavior they lock."]]),
    ].join("");
    const paths = Object.fromEntries(extractRules(log).map((rule) => [rule.text, rule.paths]));
    assert.deepEqual(paths, {
      "Scope every query by the current tenant.": ["app/graphql/**", "app/controllers/api/**"],
      "Paginate every list endpoint with a cap.": ["lib/**", "src/**/*.{ts,tsx}"],
      "Every model keeps its validations in the model.": ["app/models/**"],
      "Never log the request body in production.": [],
      "Name tests after the behavior they lock.": [],
    });
  });

  it("keeps the paths the file has now apart from the ones the rule came in with", () => {
    const log = [
      commit("1111111", "2026-03-01T00:00:00Z", ".claude/rules/api.md", [
        ["+", "---"],
        ["+", "paths: app/graphql/**"],
        ["+", "---"],
        ["+", "- Scope every query by the current tenant."],
      ]),
      commit("2222222", "2026-04-01T00:00:00Z", ".claude/rules/api.md", [
        ["+", "---"],
        ["+", "paths: app/api/**"],
        ["+", "---"],
        [" ", "- Scope every query by the current tenant."],
      ]),
      commit("3333333", "2026-05-01T00:00:00Z", "CLAUDE.md", [["+", "- Never log the request body in production."]]),
    ].join("");
    const rules = extractRules(log).map((rule) => ({ text: rule.text, paths: rule.paths, currentPaths: rule.currentPaths }));
    assert.deepEqual(rules, [
      { text: "Scope every query by the current tenant.", paths: ["app/graphql/**"], currentPaths: ["app/api/**"] },
      { text: "Never log the request body in production.", paths: [], currentPaths: [] },
    ]);
  });

  it("keeps a comma inside a quoted glob", () => {
    const log = commit("6666666", "2026-03-01T00:00:00Z", ".claude/rules/odd.md", [
      ["+", "---"],
      ["+", "paths: [\"src/a,b/**\", 'lib/**', src/*.{ts,tsx}]"],
      ["+", "---"],
      ["+", "- Keep the odd folder names working."],
    ]);
    assert.deepEqual(extractRules(log)[0]!.paths, ["src/a,b/**", "lib/**", "src/*.{ts,tsx}"]);
  });

  it("skips YAML comments and blank lines around the paths", () => {
    const log = commit("7777777", "2026-03-01T00:00:00Z", ".claude/rules/api.md", [
      ["+", "---"],
      ["+", "paths: # the API"],
      ["+", ""],
      ["+", '  - "app/**" # controllers and models'],
      ["+", "  # the jobs too"],
      ["+", ""],
      ["+", "  - lib/jobs/** # background"],
      ["+", '  - "src/#hash/**"'],
      ["+", "description: api rules"],
      ["+", "---"],
      ["+", "- Scope every query by the current tenant."],
    ]);
    const inline = commit("8888888", "2026-03-02T00:00:00Z", ".claude/rules/web.md", [
      ["+", "---"],
      ["+", 'paths: ["web/**", "ui/**"] # front end'],
      ["+", "---"],
      ["+", "- Keep every component under a hundred lines."],
    ]);
    const paths = extractRules(log + inline).map((rule) => rule.paths);
    assert.deepEqual(paths, [
      ["app/**", "lib/jobs/**", "src/#hash/**"],
      ["web/**", "ui/**"],
    ]);
  });
});

const rule = (text: string, paths: string[]): ClassifiedTeamRule => ({
  text,
  file: ".claude/rules/api.md",
  sha: "abc1234",
  addedAt: "2026-06-01T00:00:00Z",
  removedAt: null,
  removedSha: null,
  fileDeleted: false,
  paths,
  currentPaths: paths,
  theme: "n-mais-1",
  newLabel: null,
  classified: true,
});

/** Four classified threads before the rule and four after, half of them under `app/graphql`. */
const threads = [
  { at: "2026-05-01T12:00:00Z", theme: "n-mais-1", path: "app/graphql/types/user.rb" },
  { at: "2026-05-02T12:00:00Z", theme: "n-mais-1", path: "app/graphql/types/post.rb" },
  { at: "2026-05-03T12:00:00Z", theme: "n-mais-1", path: "lib/report.rb" },
  { at: "2026-05-04T12:00:00Z", theme: "nomeacao-estilo", path: "lib/report.rb" },
  { at: "2026-06-10T12:00:00Z", theme: "nomeacao-estilo", path: "app/graphql/types/user.rb" },
  { at: "2026-06-11T12:00:00Z", theme: "n-mais-1", path: "app/graphql/types/post.rb" },
  { at: "2026-06-12T12:00:00Z", theme: "n-mais-1", path: "lib/report.rb" },
  { at: "2026-06-13T12:00:00Z", theme: "n-mais-1", path: "lib/export.rb" },
];
const window = { since: new Date("2026-01-01T00:00:00Z"), until: new Date("2026-12-01T00:00:00Z") };

function section(rules: ClassifiedTeamRule[]): Extract<TeamRulesSection, { available: true }> {
  const built = buildTeamRulesSection({ available: true, rules }, { ...window, threads, minThreads: 2 });
  assert.ok(built.available);
  return built;
}

describe("effect of a rule with paths", () => {
  it("counts only the threads under its paths", () => {
    const [scoped] = section([rule("Batch the loads in resolvers.", ["app/graphql/**"])]).rules;
    assert.deepEqual(scoped!.effect!.before, { threads: 2, themeThreads: 2, share: 1 });
    assert.deepEqual(scoped!.effect!.after, { threads: 2, themeThreads: 1, share: 0.5 });
  });

  it("counts every thread for a rule without paths", () => {
    const [global] = section([rule("Batch the loads everywhere.", [])]).rules;
    assert.deepEqual(global!.effect!.before, { threads: 4, themeThreads: 3, share: 0.75 });
    assert.deepEqual(global!.effect!.after, { threads: 4, themeThreads: 3, share: 0.75 });
  });

  it("shows the paths next to the rule in the report and lists them in the --json", () => {
    const report = { ...buildReport({ repo: "acme/api", ...window, prs: [], rows: toRows([], new Map()), classifiers: [] }), teamRules: section([rule("Batch the loads in resolvers.", ["app/graphql/**", "lib/graphql/**"]), rule("Batch the loads everywhere.", [])]) };
    const expected = {
      en: [
        'The rule "Batch the loads in resolvers." came in on Jun 1, 2026 (.claude/rules/api.md, abc1234); counting only the threads under `app/graphql/**`, `lib/graphql/**`, the theme n-mais-1 went from 100% (2 of 2 threads) to 50% (1 of 2)',
        'The rule "Batch the loads everywhere." came in on Jun 1, 2026 (.claude/rules/api.md, abc1234); the theme n-mais-1 went from 75% (3 of 4 threads)',
      ],
      "pt-BR": [
        'A regra "Batch the loads in resolvers." entrou em 01/06/2026 (.claude/rules/api.md, abc1234); contando só as threads em `app/graphql/**`, `lib/graphql/**`, o tema n-mais-1 passou de 100% (2 de 2 threads) para 50% (1 de 2)',
        'A regra "Batch the loads everywhere." entrou em 01/06/2026 (.claude/rules/api.md, abc1234); o tema n-mais-1 passou de 75% (3 de 4 threads)',
      ],
    };
    for (const language of ["en", "pt-BR"] as const) {
      const markdown = renderMarkdown(report, language);
      for (const line of expected[language]) assert.ok(markdown.includes(line), `${language}: ${line}\n\n${markdown}`);
    }
    const json = JSON.parse(renderScanJson(report)) as { teamRules: { rules: Array<{ text: string; paths: string[] }> } };
    assert.deepEqual(
      json.teamRules.rules.map((entry) => [entry.text, entry.paths]),
      [
        ["Batch the loads in resolvers.", ["app/graphql/**", "lib/graphql/**"]],
        ["Batch the loads everywhere.", []],
      ],
    );
  });
});
