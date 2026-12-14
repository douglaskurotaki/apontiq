import { BOT_CONFIG_LOG_ARGS, extractBotConfigChanges, type BotConfigChange } from "../domain/bot-config.ts";
import type { RepoRef } from "../domain/types.ts";
import type { Git } from "../git.ts";
import { formatRepo } from "../github/repo.ts";
import { cloneRoot, type TeamRulesUnavailable } from "./load-team-rules.ts";

/** Why the changes were not read: the team rules' reasons, or a shallow clone, whose oldest commit shows every file as created. */
export type BotConfigUnavailable = TeamRulesUnavailable | { available: false; reason: "shallow-clone"; root: string };

export type LoadedBotConfig = BotConfigUnavailable | { available: true; changes: BotConfigChange[] };

/** The changes to the review instructions of CodeRabbit and Copilot, from the git history of the clone of `repo` at `cwd`. No network, no model. */
export async function loadBotConfig(options: { repo: RepoRef; cwd: string }, git: Git): Promise<LoadedBotConfig> {
  const root = await cloneRoot(git, options.cwd, options.repo);
  if (!root) return { available: false, reason: "no-local-clone", repo: formatRepo(options.repo) };
  try {
    if ((await git(["rev-parse", "--is-shallow-repository"], root)).trim() === "true") return { available: false, reason: "shallow-clone", root };
    return { available: true, changes: extractBotConfigChanges(await git([...BOT_CONFIG_LOG_ARGS], root)) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { available: false, reason: "git-history-unreadable", root, error: message.split("\n")[0] ?? "" };
  }
}
