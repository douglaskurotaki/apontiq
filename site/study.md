# Open study: what happens to review findings in public repositories

Apontiq ran its own `scan`, without the classifier, on 24 active public repositories that get review from bots, and counted what happened to each review thread by the time its PR was merged. This page has the method, the list of repositories, the aggregate numbers and how to reproduce them. What can be published, and what cannot, is in [ADR-0012](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0012-estudo-aberto.md).

## What we measured

For each merged PR created in the window, `apontiq scan --no-classify` reads the review threads (a comment anchored to a line of the diff, plus its replies) and gives each thread one state at merge, from mechanical signals only:

| State | Signal |
|---|---|
| Fixed (`corrigido`) | The PR author or the commit author replied in the thread citing a commit of the PR |
| Resolved, line changed | Marked resolved, and the line changed after the comment (outdated thread) |
| Resolved, unchanged | Marked resolved, with the line left as it was |
| Changed without a record | The line changed, the thread was not resolved and nobody cited a fix |
| Ignored | None of the above: not resolved, line untouched, no fix cited |

Each thread counts for whoever opened it: a bot (an account of type Bot), a peer (a person other than the PR author) or the PR author (self-review). A reply written by a bot is nobody's answer, the same rule as the [reviewer scorecard](/commands/scan#reviewer-scorecard). Two derived numbers:

- **Changed the code** adds fixed, resolved with the line changed and changed without a record.
- **No human reply** is the share of threads where no person wrote anything after the opening comment.

## How the repositories were chosen

The criteria were written on 2026-12-10, before any search or scan, so that the selection could not be tuned to the results. They are mechanical: anyone can run the same queries and checks.

**Window.** Merged PRs created from 2026-09-11 (90 days before 2026-12-10) to the day of the scan.

**Pool.** For each of these 10 review bots, the GitHub issue search `is:pr is:public is:merged merged:2026-11-26..2026-12-09 reviewed-by:app/<bot>`, sorted by creation date (newest first), first 300 results:

`coderabbitai`, `copilot-pull-request-reviewer`, `gemini-code-assist`, `cursor`, `greptile-apps`, `sourcery-ai`, `claude`, `chatgpt-codex-connector`, `qodo-code-review`, `devin-ai-integration`.

The pool is the set of repositories of those PRs.

**Order.** The pool is sorted by the SHA-256 (hex) of the lowercase `owner/name`. Nobody chooses this order, and it does not favor any size, language or bot.

**Walk.** In that order, a repository enters when it passes every check, in this order:

1. Public, not archived and not a fork. Repositories of the Apontiq maintainer and of the organizations he works with are left out.
2. At least 60 and at most 1,000 merged PRs created in the window (search count `repo:<owner/name> is:pr is:merged created:>=2026-09-11`). The floor keeps active repositories; the ceiling keeps team-sized ones and the study within the GitHub API budget.
3. At least 5 different people (accounts that are not bots) authored merged PRs created in the window, counted over the 100 most recent ones.
4. A bot opened at least one review thread in one of the 50 most recent merged PRs created in the window, reading the first 10 threads of each PR.
5. At most 5 repositories per primary language (as GitHub reports it) and 1 per owner.

The walk stops at 24 repositories.

**Scan.** Each repository ran `apontiq scan --repo <owner/name> --since 2026-09-11 --no-classify --json`. A scan that stopped at the API rate limit was run again after the reset, and continued where it stopped.

## The repositories

_Filled in after the walk._

## Results

_Filled in after the scans._

## Limits

- **Mechanical signals only.** A thread counts as fixed only when the PR author or the commit author cites a commit in it. A fix nobody wrote down shows up as resolved or changed, so the fixed share is a floor, not an estimate of real fixes.
- **Resolved is a signal, not proof.** The line of a resolved thread may have changed for another reason, and a resolved thread with the line unchanged may have been fixed elsewhere in the file.
- **No classifier.** A refusal with a reason (`recusado`), the severe themes and the repetition of the same finding by two reviewers need the classifier, and are out of this study. A refusal shows up here as resolved or ignored.
- **What the scan reads.** The first 100 threads, the first 20 comments of each thread and the last 100 commits of each PR. Only merged PRs: a PR closed without merge is out.
- **90 days.** One window, read once. A thread resolved after the scan is not seen.
- **Public open source is not a company team.** Maintainers, outside contributors and review habits differ, and each repository configures its bots in its own way (paths, thresholds, plan). A bot's row mixes those setups.
- **Big repositories weigh more.** The pooled shares are dominated by the repositories with the most threads. The median across repositories is shown next to them.
- **A bot's row is about the team as much as the bot.** It describes what these repositories did with the bot's findings, not how good the bot is.

## How to reproduce

The reviewer scorecard is on the `main` branch and ships in the next npm release after 0.1.2. Until then, run it from a clone:

```bash
git clone https://github.com/douglaskurotaki/apontiq && cd apontiq && npm ci
npm run dev -- scan --repo owner/name --since 2026-09-11 --no-classify --json --out owner__name.json
```

Each JSON has `closureByKind` (the closure per kind of reviewer) and `reviewerScorecard` (one row per bot, plus the peers and the PR author, with `findings`, `closure`, `resolvedChangedLine`, `resolvedUnchanged` and `changedCode`). The pooled shares are the sum of those counts over the repositories, divided by the sum of threads. "No human reply" comes from the cached PRs (`$APONTIQ_CACHE_DIR/<owner>/<name>/pull-requests/`): a thread whose comments after the first are all from bots, or that has none.
