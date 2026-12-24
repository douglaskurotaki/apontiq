import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { runAction, type ActionDeps } from "../src/action/run.ts";
import { GitHubError } from "../src/github/graphql.ts";

/** GitHub keeps the base commit from when the PR was opened: `57a1e000000` is behind the tip of the base branch. */
const SAME_REPO_EVENT = { pull_request: { number: 7, head: { repo: { full_name: "acme/api" } }, base: { ref: "main", sha: "57a1e000000" } } };
const FORK_EVENT = { pull_request: { number: 7, head: { repo: { full_name: "someone/api" } }, base: { ref: "main", sha: "57a1e000000" } } };

const CONFIG_PATH = "/tmp/runner/apontiq-config.json";

/** What the pulls API answers for PR #7; its head moved on since the event. */
const PULL = { state: "open", merged: false, html_url: "https://github.com/acme/api/pull/7", head: { sha: "c0ffee10000" }, base: { ref: "main", sha: "57a1e000000" } };

/** Commit at the tip of the base branch. */
const BASE_TIP = "b45e5ha0000";

/** What the Action asks the API, in order, to read the config of a PR into `main`. */
const CONFIG_REQUESTS = ["/repos/acme/api/pulls/7", "/repos/acme/api/git/ref/heads/main", `/repos/acme/api/contents/.apontiq.json?ref=${BASE_TIP}`];

/** `baseConfig`: text of .apontiq.json at the tip of the base branch; null answers 404 like the API does. */
function harness(event: unknown = SAME_REPO_EVENT, baseConfig: string | null = null, pull: unknown = PULL) {
  const calls: string[][] = [];
  const logs: string[] = [];
  const written = new Map<string, string>();
  const requests: string[] = [];
  const posts: { path: string; body: unknown }[] = [];
  const deps: ActionDeps = {
    version: "9.9.9",
    run: async (argv) => {
      calls.push(argv);
      return 0;
    },
    readEvent: async () => event,
    log: (line) => logs.push(line),
    writeFile: async (path, text) => {
      written.set(path, text);
    },
    rest: (async (method: string, path: string, body?: unknown) => {
      if (method === "POST") {
        posts.push({ path, body });
        return {};
      }
      requests.push(path);
      if (path.startsWith("/repos/acme/api/pulls/")) return pull;
      if (path.startsWith("/repos/acme/api/git/ref/heads/")) return { object: { sha: BASE_TIP, type: "commit" } };
      if (baseConfig === null) throw new GitHubError("GitHub respondeu 404: Not Found", 404);
      return { type: "file", encoding: "base64", content: Buffer.from(baseConfig).toString("base64") };
    }) as ActionDeps["rest"],
  };
  return { calls, logs, deps, written, requests, posts };
}

const BASE_ENV = { GITHUB_REPOSITORY: "acme/api", GITHUB_EVENT_PATH: "/event.json", INPUT_MODEL: "haiku", INPUT_PULL_REQUEST: "7", RUNNER_TEMP: "/tmp/runner", APONTIQ_LANG: "pt-BR" };

describe("runAction", () => {
  it("classifies with the subscription token and posts the status", async () => {
    const { calls, deps } = harness();
    const code = await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-x" }, deps);
    assert.equal(code, 0);
    assert.deepEqual(calls, [["status", "7", "--repo", "acme/api", "--config-file", CONFIG_PATH, "--post", "--classifier", "claude", "--classifier-auth", "subscription", "--model", "haiku"]]);
  });

  it("classifies in api-key mode with the API key input, which wins over the subscription token", async () => {
    for (const oauth of [undefined, "sk-ant-oat01-x"]) {
      const { calls, logs, deps } = harness();
      assert.equal(await runAction({ ...BASE_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", CLAUDE_CODE_OAUTH_TOKEN: oauth }, deps), 0);
      assert.deepEqual(calls, [["status", "7", "--repo", "acme/api", "--config-file", CONFIG_PATH, "--post", "--classifier", "claude", "--classifier-auth", "api-key", "--model", "haiku"]]);
      assert.match(logs.join("\n"), /Classificação pela chave de API \(anthropic-api-key\)/);
    }
  });

  it("names the cloud switch, not the key, when the job env puts a cloud provider ahead of the API key", async () => {
    const switches = [
      ["CLAUDE_CODE_USE_BEDROCK", "1"],
      ["CLAUDE_CODE_USE_VERTEX", "true"],
      ["CLAUDE_CODE_USE_ANTHROPIC_AWS", "1"],
      ["CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD", "1"],
    ];
    for (const [name, value] of switches) {
      const { calls, logs, deps } = harness();
      await runAction({ ...BASE_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", [name!]: value }, deps);
      assert.deepEqual(calls[0]!.slice(-4, -2), ["--classifier-auth", "api-key"]);
      const log = logs.join("\n");
      assert.match(log, new RegExp(`Classificação pela conta de nuvem do ${name}, que o Claude Code põe na frente da anthropic-api-key`));
      assert.doesNotMatch(log, /Classificação pela chave de API/);
    }
    const { logs, deps } = harness();
    await runAction({ ...BASE_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", CLAUDE_CODE_USE_BEDROCK: "0" }, deps);
    assert.match(logs.join("\n"), /Classificação pela chave de API \(anthropic-api-key\)/);
  });

  it("names the switch Claude Code routes to when the job env turns on more than one", async () => {
    const cases: [Record<string, string>, string][] = [
      [{ CLAUDE_CODE_USE_VERTEX: "1", CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD: "1" }, "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD"],
      [{ CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD: "1", CLAUDE_CODE_USE_ANTHROPIC_AWS: "1" }, "CLAUDE_CODE_USE_ANTHROPIC_AWS"],
      [{ CLAUDE_CODE_USE_ANTHROPIC_AWS: "1", CLAUDE_CODE_USE_FOUNDRY: "1" }, "CLAUDE_CODE_USE_FOUNDRY"],
      [{ CLAUDE_CODE_USE_ANTHROPIC_AWS: "1", CLAUDE_CODE_USE_BEDROCK: "1" }, "CLAUDE_CODE_USE_BEDROCK"],
    ];
    for (const [switches, expected] of cases) {
      const { logs, deps } = harness();
      await runAction({ ...BASE_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", ...switches }, deps);
      assert.match(logs.join("\n"), new RegExp(`conta de nuvem do ${expected},`), JSON.stringify(switches));
    }
  });

  it("falls back to --no-classify and says severe findings are not detected when neither credential is set", async () => {
    for (const token of [undefined, "", "  "]) {
      const { calls, logs, deps } = harness();
      await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: token, ANTHROPIC_API_KEY: token }, deps);
      assert.deepEqual(calls, [["status", "7", "--repo", "acme/api", "--config-file", CONFIG_PATH, "--post", "--no-classify"]]);
      assert.match(logs.join("\n"), /Sem anthropic-api-key nem claude-code-oauth-token: rodando com --no-classify/);
      assert.match(logs.join("\n"), /graves não são detectados sem classificação/);
    }
  });

  it("starts the log with the Apontiq version and the source the workflow resolved", async () => {
    const { logs, deps } = harness();
    await runAction({ ...BASE_ENV, GITHUB_ACTION_PATH: "/home/runner/work/_actions/douglaskurotaki/apontiq/v9.9.9" }, deps);
    assert.equal(logs[0], "Apontiq 9.9.9, rodando a fonte em /home/runner/work/_actions/douglaskurotaki/apontiq/v9.9.9.");
  });

  it("logs the version even when it stops before running status", async () => {
    const { logs, deps } = harness();
    assert.equal(await runAction({ ...BASE_ENV, GITHUB_REPOSITORY: undefined }, deps), 1);
    assert.equal(logs[0], "Apontiq 9.9.9.");
  });

  it("does not require ANTHROPIC_API_KEY", async () => {
    const { calls, deps } = harness();
    assert.equal(await runAction({ ...BASE_ENV }, deps), 0);
    assert.equal(calls.length, 1);
  });

  it("takes the PR number from the event when the input is empty", async () => {
    const { calls, deps } = harness();
    await runAction({ ...BASE_ENV, INPUT_PULL_REQUEST: "", CLAUDE_CODE_OAUTH_TOKEN: "t" }, deps);
    assert.equal(calls[0]![1], "7");
  });

  it("fails with a pt-BR message when there is no PR number anywhere", async () => {
    const { calls, logs, deps } = harness({});
    const code = await runAction({ ...BASE_ENV, INPUT_PULL_REQUEST: "" }, deps);
    assert.equal(code, 1);
    assert.equal(calls.length, 0);
    assert.match(logs.join("\n"), /número do PR/);
  });

  it("fails when the repository is missing", async () => {
    const { deps, logs } = harness();
    assert.equal(await runAction({ ...BASE_ENV, GITHUB_REPOSITORY: undefined }, deps), 1);
    assert.match(logs.join("\n"), /GITHUB_REPOSITORY/);
  });

  it("for a PR from a fork never classifies and does not post: the token is read-only there", async () => {
    const { calls, logs, deps } = harness(FORK_EVENT);
    const code = await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-x", ANTHROPIC_API_KEY: "sk-ant-api03-x" }, deps);
    assert.equal(code, 0);
    assert.deepEqual(calls, [["status", "7", "--repo", "acme/api", "--config-file", CONFIG_PATH, "--no-classify"]]);
    assert.match(logs.join("\n"), /fork/);
  });

  it("treats a deleted fork (no head repo) as a fork", async () => {
    const { calls, deps } = harness({ pull_request: { number: 7, head: { repo: null } } });
    await runAction({ ...BASE_ENV, CLAUDE_CODE_OAUTH_TOKEN: "t" }, deps);
    assert.ok(!calls[0]!.includes("--post"));
  });

  it("works without an event file (manual call) as long as the PR input is given", async () => {
    const { calls, deps } = harness();
    deps.readEvent = async () => {
      throw new Error("ENOENT");
    };
    await runAction({ ...BASE_ENV, GITHUB_EVENT_PATH: undefined, CLAUDE_CODE_OAUTH_TOKEN: "t" }, deps);
    assert.deepEqual(calls[0], ["status", "7", "--repo", "acme/api", "--config-file", CONFIG_PATH, "--post", "--classifier", "claude", "--classifier-auth", "subscription", "--model", "haiku"]);
  });

  it("propagates the exit code of the status command", async () => {
    const { deps } = harness();
    deps.run = async () => 1;
    assert.equal(await runAction({ ...BASE_ENV }, deps), 1);
  });

  describe("team config from the base branch", () => {
    it("reads .apontiq.json at the tip of the base branch, not at the base commit GitHub keeps on the PR, and hands it to status as a file", async () => {
      const text = JSON.stringify({ check: { severeThemes: ["n-plus-1"], silentSevereResolve: "pending" } });
      const { calls, logs, deps, written, requests } = harness(SAME_REPO_EVENT, text);
      assert.equal(await runAction({ ...BASE_ENV }, deps), 0);
      assert.deepEqual(requests, CONFIG_REQUESTS);
      assert.equal(written.get(CONFIG_PATH), text);
      assert.ok(calls[0]!.join(" ").includes(`--config-file ${CONFIG_PATH}`));
      assert.match(logs.join("\n"), /\.apontiq\.json lido da branch base \(b45e5ha\).*não do código do PR/);
    });

    it("without the file on the base, says so, uses the defaults and still pins status away from any local file", async () => {
      const { calls, logs, deps, written } = harness();
      assert.equal(await runAction({ ...BASE_ENV }, deps), 0);
      assert.match(logs.join("\n"), /sem \.apontiq\.json na branch base.*padrões/);
      assert.equal(written.get(CONFIG_PATH), "{}");
      assert.ok(calls[0]!.includes("--config-file"));
    });

    it("fails with a clear error and does not run status when the base file is not valid JSON", async () => {
      const { calls, logs, deps } = harness(SAME_REPO_EVENT, "{oops");
      assert.equal(await runAction({ ...BASE_ENV }, deps), 1);
      assert.equal(calls.length, 0);
      assert.match(logs.join("\n"), /branch base.*não é um JSON válido/);
    });

    it("fails when the base file breaks the schema", async () => {
      const { calls, logs, deps } = harness(SAME_REPO_EVENT, JSON.stringify({ check: { severeThemes: ["tema-que-nao-existe"] } }));
      assert.equal(await runAction({ ...BASE_ENV }, deps), 1);
      assert.equal(calls.length, 0);
      assert.match(logs.join("\n"), /tema desconhecido/);
    });

    it("leaves out a top-level key this version does not read, with a warning, and still publishes", async () => {
      const text = JSON.stringify({ check: { silentSevereResolve: "pending" }, algoNovo: { x: 1 }, "50%\n::stop-commands::x": 1 });
      const { calls, logs, deps, written } = harness(SAME_REPO_EVENT, text);
      assert.equal(await runAction({ ...BASE_ENV, APONTIQ_LANG: "en" }, deps), 0);
      assert.equal(calls.length, 1);
      assert.deepEqual(JSON.parse(written.get(CONFIG_PATH)!), { check: { silentSevereResolve: "pending" } });
      const warning = logs.find((line) => line.startsWith("::warning::"));
      assert.equal(
        warning,
        '::warning::.apontiq.json on the base branch has keys this version of the Action (9.9.9) does not read, left out: "algoNovo", "50%25\\n::stop-commands::x". Update the Action to use them.',
      );
      assert.ok(!logs.some((line) => line.includes("\n")));
    });

    it("warns in pt-BR too", async () => {
      const { logs, deps } = harness(SAME_REPO_EVENT, JSON.stringify({ algoNovo: {} }));
      assert.equal(await runAction({ ...BASE_ENV }, deps), 0);
      assert.ok(logs.includes('::warning::O .apontiq.json da branch base tem chaves que esta versão da Action (9.9.9) não lê, deixadas de fora: "algoNovo". Atualize a Action para usá-las.'));
    });

    it("fails on a check key this version does not read, since the gate cannot honor it", async () => {
      const { calls, logs, deps } = harness(SAME_REPO_EVENT, JSON.stringify({ check: { silentSevereResolve: "pending", algoNovo: "pending" } }));
      assert.equal(await runAction({ ...BASE_ENV, APONTIQ_LANG: "en" }, deps), 1);
      assert.equal(calls.length, 0);
      assert.ok(logs.includes('apontiq: base branch configuration: Invalid .apontiq.json: unknown key "check.algoNovo".'));
    });

    it("fails closed on a config from before 0.7.0 instead of leaving graveThemes out like an unknown key", async () => {
      for (const key of ["graveThemes", "severeThemes"]) {
        const { calls, logs, deps, posts } = harness(SAME_REPO_EVENT, JSON.stringify({ [key]: ["n-plus-1"] }));
        assert.equal(await runAction({ ...BASE_ENV, APONTIQ_LANG: "en" }, deps), 1);
        assert.deepEqual(calls, []);
        assert.ok(logs.some((line) => line.includes(`"${key}" is now "check.severeThemes"`)), logs.join("\n"));
        assert.deepEqual(posts.map(({ body }) => (body as { state: string }).state), ["failure"]);
      }
    });

    it("publishes failure on the PR's current head when the base file is invalid, so an earlier success does not stand", async () => {
      const invalid = ["{oops", JSON.stringify({ check: { severeThemes: ["tema-que-nao-existe"] } }), JSON.stringify({ check: { algoNovo: 1 } })];
      for (const text of invalid) {
        const { calls, deps, posts } = harness(SAME_REPO_EVENT, text);
        assert.equal(await runAction({ ...BASE_ENV }, deps), 1);
        assert.equal(calls.length, 0);
        assert.deepEqual(posts, [
          {
            path: "/repos/acme/api/statuses/c0ffee10000",
            body: {
              state: "failure",
              context: "apontiq/closure",
              description: "configuração inválida na branch base",
              target_url: "https://github.com/acme/api/pull/7",
            },
          },
        ]);
      }
    });

    it("publishes nothing for an invalid base file on a PR from a fork, whose token is read-only", async () => {
      const { deps, logs, posts } = harness(FORK_EVENT, "{oops");
      assert.equal(await runAction({ ...BASE_ENV }, deps), 1);
      assert.deepEqual(posts, []);
      assert.match(logs.join("\n"), /não é um JSON válido/);
    });

    it("publishes nothing for an invalid base file on a PR that is no longer open", async () => {
      for (const [merged, word] of [[true, "merged"], [false, "closed without merge"]] as const) {
        const { deps, logs, posts } = harness(SAME_REPO_EVENT, "{oops", { ...PULL, state: "closed", merged });
        assert.equal(await runAction({ ...BASE_ENV, APONTIQ_LANG: "en" }, deps), 1);
        assert.deepEqual(posts, []);
        assert.equal(logs.at(-1), `PR #7 is ${word}: there is nothing to protect, so the apontiq/closure status was not published.`);
      }
    });

    it("reads the PR again before publishing the failure, since it can get a push or close while the config is read", async () => {
      const closed = "PR #7 is closed without merge: there is nothing to protect, so the apontiq/closure status was not published.";
      const cases = [
        { later: { ...PULL, head: { sha: "dead1230000" } }, paths: ["/repos/acme/api/statuses/dead1230000"], last: "Status published on dead123: apontiq/closure · failure · invalid configuration on the base branch" },
        { later: { ...PULL, state: "closed" }, paths: [], last: closed },
      ];
      for (const { later, paths, last } of cases) {
        const { deps, logs, posts } = harness(SAME_REPO_EVENT, "{oops");
        const rest = deps.rest;
        let configRead = false;
        deps.rest = (async (method: "GET" | "POST", path: string, body?: unknown) => {
          if (path.includes("/contents/")) configRead = true;
          return configRead && path === "/repos/acme/api/pulls/7" ? later : rest(method, path, body);
        }) as ActionDeps["rest"];
        assert.equal(await runAction({ ...BASE_ENV, APONTIQ_LANG: "en" }, deps), 1);
        assert.deepEqual(posts.map((post) => post.path), paths);
        assert.equal(logs.at(-1), last);
      }
    });

    it("reads the branch the PR targets now, not the event's, as in a re-run after the PR's base changed", async () => {
      const { deps, requests } = harness(SAME_REPO_EVENT, "{}", { ...PULL, base: { ref: "release/2.x#1" } });
      assert.equal(await runAction({ ...BASE_ENV }, deps), 0);
      assert.equal(requests[1], "/repos/acme/api/git/ref/heads/release/2.x%231");
    });

    it("fails without publishing, instead of using the defaults, when the base branch is gone", async () => {
      const messages = {
        en: 'apontiq: base branch configuration: branch "main", the base of PR #7, was not found, so there is no configuration to read.',
        "pt-BR": 'apontiq: configuração da branch base: a branch "main", base do PR #7, não foi encontrada, então não há configuração para ler.',
      };
      for (const [language, message] of Object.entries(messages)) {
        const { calls, logs, deps, written, posts } = harness();
        const rest = deps.rest;
        deps.rest = (async (method: "GET" | "POST", path: string, body?: unknown) => {
          if (path.includes("/git/ref/")) throw new GitHubError("GitHub answered 404: Not Found", 404);
          return rest(method, path, body);
        }) as ActionDeps["rest"];
        assert.equal(await runAction({ ...BASE_ENV, APONTIQ_LANG: language }, deps), 1);
        assert.equal(logs.at(-1), message);
        assert.deepEqual([calls, posts, [...written]], [[], [], []]);
      }
    });

    it("publishes on a manual call with no PR event, where the normal run publishes too", async () => {
      const { deps, posts } = harness({}, "{oops");
      assert.equal(await runAction({ ...BASE_ENV, GITHUB_EVENT_PATH: undefined }, deps), 1);
      assert.equal(posts.length, 1);
    });

    it("keeps the config error in the log and says the status did not go out when publishing it fails", async () => {
      for (const failing of ["GET /repos/acme/api/pulls/7", "POST /repos/acme/api/statuses/c0ffee10000"]) {
        const { deps, logs } = harness(SAME_REPO_EVENT, "{oops");
        const rest = deps.rest;
        let configRead = false;
        deps.rest = (async (method: "GET" | "POST", path: string, body?: unknown) => {
          if (path.includes("/contents/")) configRead = true;
          if (configRead && `${method} ${path}` === failing) throw new GitHubError("GitHub answered 403: no", 403);
          return rest(method, path, body);
        }) as ActionDeps["rest"];
        assert.equal(await runAction({ ...BASE_ENV, APONTIQ_LANG: "en" }, deps), 1);
        assert.deepEqual(logs.slice(-2), [
          "apontiq: base branch configuration: .apontiq.json is not valid JSON.",
          "apontiq: could not publish apontiq/closure as failure (GitHub answered 403: no). An earlier status on the commit still stands.",
        ]);
      }
    });

    it("fails without publishing on an API error, at any of the three reads", async () => {
      for (const failing of CONFIG_REQUESTS) {
        const { calls, logs, deps, posts } = harness();
        const rest = deps.rest;
        deps.rest = (async (method: "GET" | "POST", path: string, body?: unknown) => {
          if (path === failing) throw new GitHubError("GitHub respondeu 403: rate limit", 403);
          return rest(method, path, body);
        }) as ActionDeps["rest"];
        assert.equal(await runAction({ ...BASE_ENV }, deps), 1, failing);
        assert.equal(calls.length, 0);
        assert.deepEqual(posts, []);
        assert.match(logs.at(-1)!, /403/);
      }
    });

    it("reads the same commit on a manual call, with no PR event", async () => {
      const { deps, requests } = harness({});
      await runAction({ ...BASE_ENV, GITHUB_EVENT_PATH: undefined }, deps);
      assert.deepEqual(requests, CONFIG_REQUESTS);
    });
  });

  describe("language", () => {
    const ACTION = readFileSync(new URL("../action.yml", import.meta.url), "utf8");
    const ENGLISH_ENV = { ...BASE_ENV, APONTIQ_LANG: "en" };

    it("declares the language input with English as the default and hands it to the CLI as APONTIQ_LANG", () => {
      const input = /\n  language:\n((?: {4}.*\n)+)/.exec(ACTION)?.[1] ?? "";
      assert.match(input, /^ {4}default: en$/m, "language input with default en");
      assert.match(input, /^ {4}required: false$/m);
      const publish = ACTION.slice(ACTION.indexOf("- name: Publicar apontiq/closure"));
      assert.match(publish.slice(0, publish.indexOf("run:")), /\n {8}APONTIQ_LANG: \$\{\{ inputs\.language \}\}\n/);
    });

    it("logs in English with the default input or with no language variable, and in pt-BR with language pt-BR", async () => {
      for (const env of [ENGLISH_ENV, { ...BASE_ENV, APONTIQ_LANG: undefined }]) {
        const { calls, logs, deps } = harness();
        assert.equal(await runAction({ ...env, GITHUB_ACTION_PATH: "/actions/apontiq/v9.9.9" }, deps), 0);
        assert.deepEqual(logs, [
          "Apontiq 9.9.9, running the source in /actions/apontiq/v9.9.9.",
          "Configuration: no .apontiq.json on the base branch (b45e5ha); using the defaults.",
          "No anthropic-api-key or claude-code-oauth-token: running with --no-classify. Severe findings are not detected without classification, except by the severity a bot wrote; the status carries only the counts of the mechanical closure.",
        ]);
        assert.equal(calls.length, 1);
      }

      const { logs, deps } = harness();
      await runAction({ ...BASE_ENV, GITHUB_ACTION_PATH: "/actions/apontiq/v9.9.9" }, deps);
      assert.equal(logs[0], "Apontiq 9.9.9, rodando a fonte em /actions/apontiq/v9.9.9.");
      assert.match(logs[1]!, /^Configuração: sem \.apontiq\.json na branch base/);
    });

    it("says in English which credential classifies, and that a fork PR does not post", async () => {
      const key = harness();
      await runAction({ ...ENGLISH_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-x" }, key.deps);
      assert.equal(key.logs.at(-1), "Classifying with the API key (anthropic-api-key); the claude-code-oauth-token goes unused.");

      const cloud = harness();
      await runAction({ ...ENGLISH_ENV, ANTHROPIC_API_KEY: "sk-ant-api03-x", CLAUDE_CODE_USE_BEDROCK: "1" }, cloud.deps);
      assert.equal(cloud.logs.at(-1), "Classifying on the CLAUDE_CODE_USE_BEDROCK cloud account, which Claude Code puts ahead of the anthropic-api-key.");

      const fork = harness(FORK_EVENT);
      await runAction({ ...ENGLISH_ENV }, fork.deps);
      assert.equal(fork.logs.at(-1), "PR from a fork: without secrets and with a read-only token, apontiq/closure is not published. The closure shows up only in this log.");

      const config = harness(SAME_REPO_EVENT, "{}");
      await runAction({ ...ENGLISH_ENV }, config.deps);
      assert.equal(config.logs[1], "Configuration: .apontiq.json read from the base branch (b45e5ha) through the GitHub API, not from the PR's code.");
    });

    it("fails with English errors, including the ones thrown outside the Action", async () => {
      const noRepo = harness();
      assert.equal(await runAction({ ...ENGLISH_ENV, GITHUB_REPOSITORY: undefined }, noRepo.deps), 1);
      assert.equal(noRepo.logs.at(-1), "apontiq: GITHUB_REPOSITORY is missing: the Action has to run inside a GitHub workflow.");

      const badRepo = harness();
      assert.equal(await runAction({ ...ENGLISH_ENV, GITHUB_REPOSITORY: "nope" }, badRepo.deps), 1);
      assert.equal(badRepo.logs.at(-1), 'apontiq: Invalid repository: "nope". Use owner/name.');

      const noPr = harness({});
      assert.equal(await runAction({ ...ENGLISH_ENV, INPUT_PULL_REQUEST: "" }, noPr.deps), 1);
      assert.equal(noPr.logs.at(-1), "apontiq: Could not find the PR number. Use the pull_request, pull_request_review or pull_request_review_comment triggers, or pass `pull-request`.");

      const badConfig = harness(SAME_REPO_EVENT, JSON.stringify({ check: { severeThemes: ["tema-que-nao-existe"] } }));
      assert.equal(await runAction({ ...ENGLISH_ENV }, badConfig.deps), 1);
      assert.deepEqual(badConfig.logs.slice(-2), [
        'apontiq: base branch configuration: Invalid .apontiq.json: unknown theme in "check.severeThemes": "tema-que-nao-existe".',
        "Status published on c0ffee1: apontiq/closure · failure · invalid configuration on the base branch",
      ]);

      const notAFile = harness();
      const rest = notAFile.deps.rest;
      notAFile.deps.rest = (async (method: "GET" | "POST", path: string, body?: unknown) => (path.includes("/contents/") ? [] : rest(method, path, body))) as ActionDeps["rest"];
      assert.equal(await runAction({ ...ENGLISH_ENV }, notAFile.deps), 1);
      assert.ok(notAFile.logs.includes("apontiq: base branch configuration: .apontiq.json on the base branch is not a file the API can read (too large or not a file)."));
      assert.equal(notAFile.posts.length, 1);

      const noBase = harness({});
      noBase.deps.rest = (async () => ({})) as ActionDeps["rest"];
      assert.equal(await runAction({ ...ENGLISH_ENV, GITHUB_EVENT_PATH: undefined }, noBase.deps), 1);
      assert.equal(noBase.logs.at(-1), "apontiq: base branch configuration: could not find the base branch of PR #7.");
    });
  });
});
