import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DEFAULT_CONFIG, parseConfig, unknownConfigKeys } from "../src/config.ts";
import { FINDING_STATES } from "../src/domain/finding.ts";
import { THEMES } from "../src/domain/taxonomy.ts";
import { messagesFor } from "../src/i18n/language.ts";
import { COMMANDS, main } from "../src/main.ts";
import { STATUS_CONTEXT } from "../src/report/commit-status.ts";
import { fakeContext } from "./fixtures.ts";

// The names people depend on (ADR-0021). Adding one is fine in a minor; a name that leaves these lists, or changes, needs a major from 1.0 on.
const FLAGS: Record<string, string[]> = {
  scan: ["--repo", "--since", "--max-prs", "--refresh", "--classifier", "--model", "--classifier-auth", "--batch-size", "--concurrency", "--reclassify", "--no-classify", "--json", "--out"],
  preflight: ["--repo", "--base", "--window", "--json", "--run"],
  rules: ["--repo", "--window", "--write"],
  status: ["--repo", "--classifier", "--model", "--classifier-auth", "--no-classify", "--json", "--post", "--dry-run"],
  resolve: ["--repo", "--classifier", "--model", "--classifier-auth", "--no-classify", "--json", "--run"],
  reply: ["--sha", "--refuse", "--message", "--pr", "--repo", "--force", "--dry-run"],
  init: ["--force", "--dry-run"],
};

const TAKES_VALUE: ReadonlySet<string> = new Set([
  "--repo", "--since", "--max-prs", "--classifier", "--model", "--classifier-auth", "--batch-size", "--concurrency", "--out", "--base", "--window", "--sha", "--refuse", "--message", "--pr",
]);

const ACTION_INPUTS = ["pull-request", "anthropic-api-key", "claude-code-oauth-token", "model", "language", "github-token"];

const SEVERE_THEMES = [
  "race-or-lock", "transaction-side-effect", "tenant-authorization", "secret-or-sensitive-data", "breaking-contract", "input-validation", "nil-or-edge-case",
];
const OTHER_THEMES = [
  "weak-test", "missing-test-case", "missing-test-file", "wrong-test-setup", "unverified-comment-claim", "outdated-comment", "incorrect-pr-description", "n-plus-1",
  "missing-limit", "schema-migration", "incorrect-query", "swallowed-error", "external-timeout-retry", "rollout-flag-deploy", "logging-metrics", "architecture-convention",
  "duplication-reuse", "naming-style", "incorrect-logic",
];

describe("compatibility contract", () => {
  it("keeps the commands and the flags the help lists", () => {
    assert.deepEqual(COMMANDS.map((command) => command.name).sort(), Object.keys(FLAGS).sort());
    for (const [name, flags] of Object.entries(FLAGS)) {
      const { help } = messagesFor("en").commands[name as keyof ReturnType<typeof messagesFor>["commands"]];
      const listed = [...help.matchAll(/^ +(--[a-z-]+)/gm)].map((match) => match[1]);
      assert.deepEqual(listed, flags, name);
    }
  });

  it("accepts every flag of the contract", async () => {
    for (const [name, flags] of Object.entries(FLAGS)) {
      for (const flag of flags) {
        // The unknown flag comes last, so parseArgs names it only after it took the one under test.
        const context = fakeContext({ language: "en" });
        assert.equal(await main([name, ...(flag === "--run" ? [flag] : TAKES_VALUE.has(flag) ? [flag, "x"] : [flag]), "--not-a-flag"], context), 1);
        assert.match(context.logs.join("\n"), /Unknown option: --not-a-flag\./, `${name} ${flag}`);
      }
    }
  });

  it("keeps the inputs of the Action and the commit status context", () => {
    const action = readFileSync(new URL("../action.yml", import.meta.url), "utf8");
    const inputs = action.slice(action.indexOf("\ninputs:\n"), action.indexOf("\nruns:\n"));
    assert.deepEqual([...inputs.matchAll(/^ {2}([a-z-]+):$/gm)].map((match) => match[1]), ACTION_INPUTS);
    assert.doesNotMatch(inputs, /required: true/, "a new input is optional");
    assert.equal(STATUS_CONTEXT, "apontiq/closure");
  });

  it("keeps the keys, the values and the defaults of .apontiq.json", () => {
    assert.deepEqual(DEFAULT_CONFIG, {
      classifier: { provider: "claude" },
      check: { severeThemes: [], silentSevereResolve: "pass", severeResolvers: [] },
      preflight: { window: "90d", minLift: 2, minSupport: 3 },
      run: { agent: "claude" },
    });
    const full = {
      classifier: { provider: "codex", model: "gpt-5", auth: "api-key" },
      check: { severeThemes: ["n-plus-1"], silentSevereResolve: "pending", severeResolvers: ["ana"] },
      preflight: { window: "30d", minLift: 3, minSupport: 5 },
      run: { agent: "codex" },
      costs: { "coderabbitai[bot]": { perMonth: 30 }, "claude[bot]": { perPullRequest: 2 } },
    };
    assert.deepEqual(unknownConfigKeys(full), []);
    assert.deepEqual(JSON.parse(JSON.stringify(parseConfig(full))), full);
    for (const other of [{ classifier: { provider: "claude", auth: "subscription" } }, { check: { silentSevereResolve: "pass" } }]) assert.doesNotThrow(() => parseConfig(other));
  });

  it("keeps the states and the theme slugs, and which themes are severe", () => {
    assert.deepEqual([...FINDING_STATES].sort(), ["changed_without_record", "fixed", "ignored", "pending", "refused", "resolved_without_record"]);
    assert.deepEqual(THEMES.filter((theme) => theme.severe).map((theme) => theme.slug), SEVERE_THEMES, "one more severe theme makes the gate harder: it needs a major");
    assert.deepEqual(THEMES.filter((theme) => !theme.severe).map((theme) => theme.slug), OTHER_THEMES);
  });
});
