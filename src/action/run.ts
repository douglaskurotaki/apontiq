import { tmpdir } from "node:os";
import { activeCloudSwitch } from "../child-env.ts";
import { CONFIG_FILE, ConfigError, parseConfig, parseConfigJson, unknownConfigKeys } from "../config.ts";
import { parseRepoSlug } from "../github/repo.ts";
import type { Rest } from "../github/rest.ts";
import type { Messages } from "../i18n/en.ts";
import { messagesFor, resolveLanguage, type Language } from "../i18n/language.ts";
import { errorText } from "../i18n/localized-error.ts";
import { STATUS_CONTEXT, type CommitStatusPayload } from "../report/commit-status.ts";

/** Everything `runAction` needs from the outside, so the choices it makes are testable without a runner. */
export interface ActionDeps {
  /** Version in the package.json next to the Action's source, which is the ref the workflow used. */
  version: string;
  /** Runs the CLI with these arguments and returns its exit code. */
  run: (argv: string[]) => Promise<number>;
  /** Parsed JSON of the workflow event (`GITHUB_EVENT_PATH`). */
  readEvent: (path: string) => Promise<unknown>;
  log: (line: string) => void;
  /** REST client with the Action's token: reads the config from the base branch and, when it is invalid, publishes the failure. */
  rest: Rest;
  writeFile: (path: string, text: string) => Promise<void>;
}

interface PullRequestEvent {
  pull_request?: { number?: unknown; head?: { repo?: { full_name?: unknown } | null } };
}

async function loadEvent(env: NodeJS.ProcessEnv, deps: ActionDeps): Promise<PullRequestEvent> {
  const path = env.GITHUB_EVENT_PATH;
  if (!path) return {};
  try {
    const event = await deps.readEvent(path);
    return typeof event === "object" && event !== null ? (event as PullRequestEvent) : {};
  } catch {
    return {};
  }
}

interface ContentsResponse {
  type?: string;
  encoding?: string;
  content?: string;
}

interface PullResponse {
  state?: string;
  merged?: boolean;
  html_url?: string;
  head?: { sha?: string };
  base?: { ref?: string };
}

interface RefResponse {
  object?: { sha?: string };
}

/**
 * The commit at the tip of the PR's base branch. Not `base.sha`, in the event or in the API: GitHub keeps
 * that one until the PR's branch takes the base in, so an open PR would run on an old config (ADR-0019).
 * The branch is resolved to a commit first because a 404 on the file means "no file, use the defaults",
 * and a deleted branch must not loosen the gate.
 */
async function resolveBaseTip(rest: Rest, repo: string, pullRequest: string, t: Messages["action"]): Promise<string> {
  const pull = await rest<PullResponse>("GET", `/repos/${repo}/pulls/${pullRequest}`);
  const branch = pull.base?.ref;
  if (!branch) throw new Error(t.noBaseBranch(pullRequest));
  let tip: RefResponse;
  try {
    tip = await rest<RefResponse>("GET", `/repos/${repo}/git/ref/heads/${branch.split("/").map(encodeURIComponent).join("/")}`);
  } catch (error) {
    if ((error as { status?: number }).status === 404) throw new Error(t.baseBranchNotFound(pullRequest, branch));
    throw error;
  }
  if (!tip.object?.sha) throw new Error(t.baseBranchNotFound(pullRequest, branch));
  return tip.object.sha;
}

/**
 * The `.apontiq.json` at this commit of the base branch, read through the API: the Action has no checkout, and
 * a checkout would hand the PR author control of the gate. Null when the commit has no such file.
 */
async function readBaseConfig(rest: Rest, repo: string, sha: string): Promise<string | null> {
  try {
    const file = await rest<ContentsResponse | unknown[]>("GET", `/repos/${repo}/contents/${CONFIG_FILE}?ref=${encodeURIComponent(sha)}`);
    if (Array.isArray(file) || file.type !== "file" || file.encoding !== "base64" || typeof file.content !== "string") {
      throw new ConfigError((messages) => messages.action.configUnreadable(CONFIG_FILE));
    }
    return Buffer.from(file.content, "base64").toString("utf8");
  } catch (error) {
    if ((error as { status?: number }).status === 404) return null;
    throw error;
  }
}

/**
 * Publishes `failure` when the base config is invalid: the job's own failure blocks no merge unless the
 * team requires it, so an earlier `success` on the commit would still count (ADR-0018). Like
 * `status --post`, it goes on the PR's current head, not the event's, and only while the PR is open:
 * the PR is read again, since it can get a push or close while the config is read.
 * Returns the line for the log.
 */
async function publishInvalidConfig(rest: Rest, repo: string, pullRequest: string, language: Language): Promise<string> {
  const { action, status } = messagesFor(language);
  try {
    const pull = await rest<PullResponse>("GET", `/repos/${repo}/pulls/${pullRequest}`);
    if (pull.state !== "open") return status.nothingToProtect(Number(pullRequest), pull.merged ? "MERGED" : "CLOSED", STATUS_CONTEXT);
    const sha = pull.head?.sha;
    if (!sha) throw new Error(action.noHeadSha(pullRequest));
    const payload: CommitStatusPayload = { state: "failure", description: status.commitStatus.invalidConfig };
    await rest("POST", `/repos/${repo}/statuses/${sha}`, { ...payload, context: STATUS_CONTEXT, target_url: pull.html_url });
    return status.posted(sha.slice(0, 7), `${STATUS_CONTEXT} · ${payload.state} · ${payload.description}`);
  } catch (error) {
    return `apontiq: ${action.invalidConfigNotPublished(STATUS_CONTEXT, errorText(error, language))}`;
  }
}

/** The runner reads a line starting with `::` as a command: `%`, CR and LF are escaped so a key cannot end the warning or start another command. */
function workflowCommandData(text: string): string {
  return text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

/**
 * Entry of the reusable GitHub Action: decides how `apontiq status` runs from
 * the workflow environment. With the `anthropic-api-key` input (`ANTHROPIC_API_KEY`)
 * it classifies with `claude -p` in `api-key` mode; with only the subscription token,
 * in `subscription` mode (ADR-0010). Without either, and always on PRs from forks
 * (no secrets, read-only token), it runs `--no-classify`. Fork PRs also skip
 * `--post`, which would fail with 403.
 *
 * The team config comes through the API from the tip of the PR's current base
 * branch, never from the PR's code, so a re-run applies the rule of now
 * (ADR-0019). It is handed to `status` as a file (`--config-file`), so a
 * checkout in the workflow cannot swap it. No file on the base means the
 * defaults (an empty config). An invalid one publishes `failure` and fails the
 * run; an API error while reading it, or a base branch that is gone, fails the
 * run and publishes nothing.
 *
 * The language comes from `APONTIQ_LANG`, which the `language` input sets
 * (English by default): the runner's locale is not the team's (ADR-0011).
 * `status` reads the same variable, so its output follows the same language.
 */
export async function runAction(env: NodeJS.ProcessEnv, deps: ActionDeps): Promise<number> {
  const language = resolveLanguage(env);
  const t = messagesFor(language).action;
  deps.log(t.started(deps.version, env.GITHUB_ACTION_PATH?.trim()));

  const repo = env.GITHUB_REPOSITORY?.trim();
  if (!repo) {
    deps.log(`apontiq: ${t.noRepository}`);
    return 1;
  }
  try {
    parseRepoSlug(repo);
  } catch (error) {
    deps.log(`apontiq: ${errorText(error, language)}`);
    return 1;
  }

  const event = await loadEvent(env, deps);
  const pullRequest = env.INPUT_PULL_REQUEST?.trim() || String(event.pull_request?.number ?? "");
  if (!/^\d+$/.test(pullRequest)) {
    deps.log(`apontiq: ${t.noPullRequest}`);
    return 1;
  }

  // A deleted fork has no head repo; treat it as a fork too.
  const headRepo = event.pull_request?.head?.repo;
  const fromFork = event.pull_request !== undefined && headRepo?.full_name !== repo;

  const configPath = `${env.RUNNER_TEMP || tmpdir()}/apontiq-config.json`;
  try {
    const sha = await resolveBaseTip(deps.rest, repo, pullRequest, t);
    const text = await readBaseConfig(deps.rest, repo, sha);
    if (text === null) {
      deps.log(t.configDefaults(CONFIG_FILE, sha.slice(0, 7)));
      await deps.writeFile(configPath, "{}");
    } else {
      const raw = parseConfigJson(text);
      const unknown = unknownConfigKeys(raw);
      const kept = unknown.length === 0 ? raw : Object.fromEntries(Object.entries(raw as object).filter(([key]) => !unknown.includes(key)));
      parseConfig(kept);
      if (unknown.length > 0) deps.log(`::warning::${workflowCommandData(t.configUnknownKeys(CONFIG_FILE, deps.version, unknown.map((key) => JSON.stringify(key))))}`);
      deps.log(t.configRead(CONFIG_FILE, sha.slice(0, 7)));
      await deps.writeFile(configPath, unknown.length === 0 ? text : JSON.stringify(kept));
    }
  } catch (error) {
    deps.log(`apontiq: ${t.configFailed(errorText(error, language))}`);
    if (error instanceof ConfigError && !fromFork) deps.log(await publishInvalidConfig(deps.rest, repo, pullRequest, language));
    return 1;
  }

  // Claude Code puts the key ahead of the OAuth token, so the key wins here too.
  const hasApiKey = Boolean(env.ANTHROPIC_API_KEY?.trim());
  const hasToken = Boolean(env.CLAUDE_CODE_OAUTH_TOKEN?.trim());
  const classify = (hasApiKey || hasToken) && !fromFork;

  const argv = ["status", pullRequest, "--repo", repo, "--config-file", configPath];
  if (!fromFork) argv.push("--post");
  if (classify) {
    // The Action only installs Claude Code, so a codex provider in .apontiq.json would have nothing to run.
    // The auth follows the inputs, not .apontiq.json: only the workflow knows which secret it passed.
    argv.push("--classifier", "claude", "--classifier-auth", hasApiKey ? "api-key" : "subscription");
    const model = env.INPUT_MODEL?.trim();
    if (model) argv.push("--model", model);
  } else {
    argv.push("--no-classify");
  }

  if (fromFork) {
    deps.log(t.fork(STATUS_CONTEXT));
  } else if (hasApiKey) {
    const cloud = activeCloudSwitch(env);
    deps.log(cloud ? t.cloudAccount(cloud, hasToken) : t.apiKey(hasToken));
  } else if (!hasToken) {
    deps.log(t.noCredential);
  }

  return deps.run(argv);
}
