# Review diagnosis: `apontiq scan`

Measures a repository's review from its merged PRs: how much of it gets closed, what it is about and where each theme shows up.

```bash
cd ~/code/my-repo
apontiq scan                          # last 6 months of the origin remote
apontiq scan --since 90d --out diagnosis.md
apontiq scan --out diagnosis.html          # a page to send to whoever does not use a terminal
apontiq scan --repo owner/name --max-prs 100 --model haiku
apontiq scan --classifier codex       # classifies with Codex instead of Claude
apontiq scan --classifier-auth api-key   # bills the API key in the environment, not the subscription
apontiq scan --no-classify            # closure only, without calling the classifier
apontiq scan --refresh                # ignores the cached PRs and reads the window again
```

```
# Review diagnosis: owner/name

Merged PRs created from Jun 7, 2026 to Dec 7, 2026.

| | |
|---|---|
| PRs | 80 (61 with review threads) |
| Threads | 289 |
| Classified | 289, with claude-code:haiku |

## Closure

State of each finding at merge. **Ignored**: no reply with a decision, thread not resolved and code untouched.

| Reviewer | Threads | Fixed | Refused | Resolved without a record | Changed without a record | Ignored |
|---|---|---|---|---|---|---|
| Bot | 170 | 12% | 4.1% | 31% | 22% | 31% |
…
```

After the closure come the ignored severe findings, the reviewer scorecard, the scorecard by PR author, the cost per finding that changed the code, the bot noise by path, where only people point it out, the themes, the predicted review by path, the team rules, the bot configuration changes and the preflight measurement (see [What the report shows](#what-the-report-shows)). The report and the progress lines follow the CLI [language](/commands/#language): English, or Brazilian Portuguese with a `pt*` locale. The `--json` is the same in both languages.

## Options

| Option | Default | What it does |
|---|---|---|
| `--repo <owner/name>` | `origin` remote | Repository to analyze |
| `--since <window>` | `6m` | `90d`, `6w`, `6m`, `1y` or `YYYY-MM-DD` |
| `--max-prs <n>` | all | Uses only the n newest PRs of the window |
| `--refresh` | — | Ignores the cached PRs and reads the window again from GitHub (see [Cache and resuming](#cache-and-resuming)) |
| `--classifier <name>` | `claude` | `claude` (`claude -p`) or `codex` (`codex exec`) |
| `--model <model>` | `sonnet` with claude; Codex's own default with codex | Classifier model (`haiku`, `sonnet`, `opus`… for Claude) |
| `--classifier-auth <mode>` | `subscription` | `subscription` or `api-key`: with `api-key`, the classifier uses the API key or cloud account in the environment (see [Classifying with an API key](/guide/privacy#api-key-mode)) |
| `--batch-size <n>` | `30` | Threads per classifier call |
| `--concurrency <n>` | `2` | Calls in parallel |
| `--reclassify` | — | Classifies again what is already in the cache |
| `--no-classify` | — | Does not call the classifier; uses only the themes already in the cache |
| `--json` | — | Report in JSON, with `schemaVersion: 1` as the first key. New keys may appear; existing ones are not renamed or removed within the same version |
| `--out <file>` | stdout | Writes the report to a file; a file ending in `.html` or `.htm` gets a web page (see [HTML page](#html-page)) |

The progress line `N PRs read (oldest: <date>)` gives the date of the oldest PR read **inside the window**: the page that reaches the window start also brings older PRs, and their dates are left out. In `apontiq scan --json`, every count the report shows as a percentage comes with that percentage, rounded as in the markdown: `closurePercentages`, `closureByKindPercentages`, and a `percent` or `percentages` field next to the counts of the scorecard, the themes, the paths, the team rules and the preflight measurement. 10 of 16 is `63` in the JSON and `63%` in the markdown; an empty sample is `null`. The two columns the markdown splits Ignored into when some thread has no verdict are always in the JSON, as `noReply` and `repliedWithoutVerdict`, next to `ignored`. The counts and the exact `share` values stay as they were.

```json
"closure": { "total": 16, "fixed": 6, "refused": 0, "resolved_without_record": 0, "changed_without_record": 0, "ignored": 10, "repliedWithoutVerdict": 0 },
"closurePercentages": { "fixed": 38, "refused": 0, "resolved_without_record": 0, "changed_without_record": 0, "ignored": 63, "noReply": 63, "repliedWithoutVerdict": 0 }
```

For a sense of timing: 80 PRs from a large public repository gave 289 threads, classified in about 1 minute. Inside a clone, the first run also links the team rules to themes (see [Team rules](#team-rules)), and that part is the slowest: a few hundred rules take a few minutes, with progress in the log (`Rules: 40/180`). The result stays in the cache, so later runs skip this step.

### When the classifier is not logged in {#classifier-login}

If `claude -p` or `codex exec` fails because of authentication (not logged in, login not read, session expired, API key requested), the scan stops at the first batch that fails that way, with the cause and the next step, instead of trying every batch to fail the same way:

```
$ apontiq scan
Classifying 289 threads in 10 batches with claude-code:sonnet…
apontiq: The classifier could not sign in: claude -p has no valid login (Not logged in · Please run /login). Run `claude` to sign in with your subscription, or use `--no-classify` to continue with the mechanical closure only.
```

With Codex the next step is `codex login`. With `--classifier-auth api-key`, the message says the CLI rejected the credential in the environment and points at the key (`ANTHROPIC_API_KEY`, or `CODEX_API_KEY`/`OPENAI_API_KEY`) instead of the login; with no credential at all, the scan stops before reading GitHub (see [Classifying with an API key](/guide/privacy#api-key-mode)). The command exits with code 1. What earlier batches already classified stays in the cache. Any other batch error keeps the usual behavior: a later batch that fails is skipped, the log says which one, and the next run tries it again.

## Cache and resuming {#cache-and-resuming}

`scan` saves the merged PRs it reads to the [local cache](/guide/privacy#what-stays-in-the-local-cache) after each page of 20, so it never loses what it already read.

- **Next runs.** A new `scan` starts from the cache and asks GitHub only for what is missing: the PRs merged or updated since the previous scan, by update date, so a PR opened before the last scan and merged after it shows up too; and, when the window goes further back than the cache, the older PRs.
- **API rate limit.** When GitHub refuses a request for the rate limit, `scan` stops with exit code 1, says how many PRs are already in the cache and when the limit resets (local time), and running the same command again picks up where it stopped. It does not wait for the limit by itself.
- **What the cache does not see.** Each PR stays as it was read. A late reply or a thread resolved after the merge only comes in if GitHub moved the PR's update date. `--refresh` ignores the cached PRs and reads the whole window again; the classifications stay in the cache.

```bash
apontiq scan --repo owner/name --since 60d --no-classify
```

Here the rate limit stops the scan after 340 PRs:

```
Fetching merged PRs of owner/name created since 2026-10-11…
  20 PRs read (oldest: 2026-12-04)
  …
  340 PRs read (oldest: 2026-11-02)
apontiq: GitHub refused the request for the API rate limit. 340 PRs of owner/name are already in the cache. The limit resets at 03:42 PM. After that, run the same command again: the scan continues where it stopped.
```

The same command, after 03:42 PM:

```
Fetching merged PRs of owner/name created since 2026-10-11…
  340 PRs of the window are already in the cache; the scan only fetches what changed or is missing.
  3 PRs read (merged or updated since the last scan)
  23 PRs read (oldest: 2026-10-30)
  …
```

If a `scan --refresh` stops at the rate limit, the message says how to resume. Once it has saved a page of the new reading, run it again without `--refresh`: with the flag, it would start over from the newest PR. If it stopped before saving any page, run it again with `--refresh`: without the flag, the scan would resume from the old cache and skip the re-read.

## HTML page {#html-page}

With an `--out` file ending in `.html` or `.htm`, in any case, `scan` writes the report as a web page, to send to whoever does not use a terminal: a teammate, a manager, whoever picks the review bots.

```bash
apontiq scan --since 90d --out diagnosis.html
```

```
Report written to diagnosis.html
```

The page has the same sections, tables, notes and PR links as the markdown, in the same [language](/commands/#language). It is a single file that needs nothing else: the style is inside it, and it loads no script, image, font or anything else from the network, so opening it sends nothing anywhere. It follows the light or dark theme of the system, and a line at the bottom says it was generated by Apontiq, with a link to apontiq.com.

The page carries the repository's review: PR links, bot logins, file paths and the text of the team rules. Before sending it, check that the person may see that. `--json` does not combine with an `.html` file: drop `--json` for the page, or give `--out` another extension for the JSON.

## What the report shows

### Closure

This is the state of each finding (review thread) at merge, by kind of reviewer: bot, peer or the PR author (self-review).

| State | How it is detected |
|---|---|
| Fixed (`fixed`) | The PR author or the commit author replies citing a commit from the PR (SHA or link), or the classifier reads in a reply that the fix was made |
| Refused (`refused`) | The reply refuses or postpones, with a reason |
| Resolved without a record (`resolved_without_record`) | Thread resolved with no reply that records a decision |
| Changed without a record (`changed_without_record`) | The code on the line changed (outdated thread) with no reply that records a decision |
| Ignored (`ignored`) | None of the above: no decision, not resolved and the code untouched |

A SHA closes the finding only when it comes from someone who can vouch for the fix ([ADR-0008](https://github.com/douglaskurotaki/apontiq/blob/main/docs/adr/0008-sha-so-fecha-pelo-autor.md)): the PR author or the author of the cited commit (the GitHub account linked to the commit's email). A reviewer writing "still breaks in abc1234", a bot (even a bot that authored the PR, such as Dependabot) or anyone else citing a commit closes nothing: the reply counts as a reply without a SHA, and the classifier decides. When the commit's email is not linked to any GitHub account, or is linked to an account GitHub can no longer return (suspended or deleted), only the PR author closes the finding with that SHA. The same goes for PRs read from a cache written before this rule.

#### Without a classifier {#without-a-classifier}

With no verdict from the classifier, no reply becomes `Refused`, and `Fixed` counts only the SHA the author cites. `--no-classify` makes no new call but reuses the cache: a thread classified earlier, with the same replies, keeps its verdict. A thread has no verdict when it was never classified (with `--no-classify`, or because its batch failed) or when it got a new reply after the cached classification and the scan did not classify it again: the cached theme still holds, but the old verdict does not. So the report does not lump everything into `Ignored`:

- A line at the top, right under the summary, warns that `Fixed` counts only a cited SHA. When only some threads have no verdict, the line says how many.
- The `Ignored` column splits in two. **No reply** is a thread where no person replied with a decision. **Replied, no verdict** is a thread where a person replied without citing a SHA, without resolving the thread and without changing the line: it may have been a fix or a refusal, and only the classifier would tell which.
- Only a person's reply counts. A reply from a bot, the reviewer itself saying "Addressed in …" or another bot, leaves the thread in `No reply`.
- The reviewer scorecard splits the same way. It also splits when only the verdict over people's replies is missing, in a cache entry from before that verdict, and its legend explains the two columns.

```bash
apontiq scan --repo owner/name --no-classify
```

```
# Review diagnosis: owner/name

Merged PRs created from Jun 7, 2026 to Dec 7, 2026.

| | |
|---|---|
| PRs | 80 (61 with review threads) |
| Threads | 289 |
| Classified | 0 |

**Without a classifier:** Fixed counts only a reply in which the author of the PR or of a commit cites the SHA of a PR commit. The other replies have no verdict: without the classifier, the report cannot tell a fix from a refusal.

## Closure

State of each finding at merge. **No reply**: no reply from a person with a decision, thread not resolved and code untouched. **Replied, no verdict**: a person replied without citing a SHA, the thread was not resolved and the code was left untouched, but there is no classifier verdict to tell a fix from a refusal. The two columns add up to the `ignored` state.

| Reviewer | Threads | Fixed | Refused | Resolved without a record | Changed without a record | No reply | Replied, no verdict |
|---|---|---|---|---|---|---|---|
| Bot | 170 | 2.9% | 0% | 31% | 22% | 28% | 16% |
…
```

The state in the `--json` does not change: both columns are still `ignored`. Each closure count (`closure`, `closureByKind` and the `closure` of each `reviewerScorecard` row) gains `repliedWithoutVerdict`, how many of the ignored threads had a person's reply without a verdict, and the report gains `withoutVerdict`, how many threads have no verdict. When every thread has both verdicts, the one over every reply and the one over people's replies, both numbers are 0 and the report stays as before. A cache entry from before the people-only verdict has only the first, so `withoutVerdict` is 0 but the scorecard can still split. The `status` closure and the gate do not change: there, a reply without a verdict is still pending.

### Ignored severe findings

These are the themes of authorization/tenant, secrets or sensitive data, broken contract, race/lock, transaction/side effect, nil/edge case and input validation. The report links each PR where one of them was ignored.

### Reviewer scorecard

How much each reviewer is listened to, in your team's own history. Each bot gets a row, by login. People are grouped into two rows, `Peers` and `PR author (self-review)`, and never named: the scorecard compares reviewers, it does not rate people. Rows are sorted by number of findings.

```
## Reviewer scorecard

How much each reviewer is listened to. Each bot gets a row, by login; people are grouped into two rows, peers and the PR author, without names. Replies from bots, the reviewer itself or another one, count as nobody's answer, so a bot's shares can differ from the Bot row of the Closure table.

**Resolved, line changed**: thread resolved with the line already changed, a likely fix. **Resolved, unchanged**: resolved with the line intact, a likely dismissal. **Changed the code** adds up fixed, resolved with the line changed and changed without a record: it is a signal, not proof, because the line may have changed for another reason. **Severe theme**: share of the classified findings that fell in a severe theme. **Severe ignored**: share of the severe ones that reached the merge without a decision. **Repeats**: share of the classified findings that repeat one another reviewer opened earlier in the same PR (same theme, same file, lines at most 10 apart). **Unique**: share that no other reviewer pointed out in the PR. A bot pointing twice at the same spot repeats no one; among people, each person is a reviewer, so a peer repeating another peer counts.

| Reviewer | Findings | PRs | Fixed | Refused | Resolved, line changed | Resolved, unchanged | Changed without a record | Ignored | Changed the code | Severe theme | Severe ignored | Repeats | Unique |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `coderabbitai[bot]` | 120 | 48 | 10% | 5% | 18% | 15% | 25% | 27% | 53% | 22% | 35% | 3.3% | 81% |
| Peers | 96 | 40 | 43% | 11% | 9.4% | 5.2% | 18% | 14% | 70% | 16% | 13% | 9.4% | 72% |
| `copilot-pull-request-reviewer[bot]` | 50 | 31 | 4% | 0% | 6% | 28% | 18% | 44% | 28% | 14% | 71% | 38% | 44% |
| PR author (self-review) | 23 | 15 | 26% | 4.3% | 8.7% | 4.3% | 39% | 17% | 74% | 13% | 33% | 4.3% | 87% |
```

- **Findings and PRs.** `Findings` counts the threads the reviewer opened, and `PRs` the merged PRs where they opened at least one.
- **Closure shares.** They add up to 100% per row: `Fixed`, `Refused`, the two halves of resolved without a record, `Changed without a record` and `Ignored`. Without a classifier, `Ignored` becomes `No reply` and `Replied, no verdict` (see [Without a classifier](#without-a-classifier)). `Changed the code` adds up fixed, resolved with the line changed and changed without a record. It is a signal, not proof: the line may have changed for another reason.
- **Resolved, split in two.** `Resolved, line changed` is a resolved thread that is also outdated: a likely fix. `Resolved, unchanged` is a resolved thread whose line was left as it was: a likely dismissal. It is the strongest mechanical sign of a noisy bot. When a person replied, a cited commit and then the classifier's verdict decide first, so a verdict of `accepted` or `refused` moves the thread to `Fixed` or `Refused`.
- **Bot replies do not count.** A reply written by a bot, the reviewer itself or another one, is nobody's answer: a thread that only bots replied to is decided by the resolved and outdated flags. The verdict the scorecard reads also leaves bots out: the classifier gives a second verdict, over people's replies alone, so a person's "I'll check" followed by a bot's "Fixed." is not a fix. That is why a bot's shares can differ from the `Bot` row of the closure table, which still reads bot replies through the verdict over every reply. A thread that both bots and people replied to, classified before this second verdict existed, is classified again once on the next run; with `--no-classify`, the flags decide it.
- **With the classifier.** `Severe theme` is the share of the reviewer's classified findings that fall in a severe theme, and `Severe ignored` is the share of those that reached the merge with no decision. `--no-classify` does not call the classifier but still reads the themes an earlier run left in the cache, so these columns, and the two repetition ones, show up whenever some finding has a theme. With no finding classified, they are left out, and a line under the table says they depend on the classifier.
- **Repetition between reviewers.** `Repeats` is the share of the reviewer's classified findings that repeat a finding another reviewer opened earlier in the same PR. `Unique` is the share that no other reviewer pointed out in the PR. Two findings point at the same thing by the [duplicate rule](/commands/status#duplicates) of `status`: same theme, same file and lines at most 10 apart, chained (a near b and b near c put all three together); an outdated thread counts by the line it was opened on. Who came first is decided by the time of the opening comment, so in a PR where CodeRabbit points at line 10 and Copilot, later, at line 12 with the same theme, the Copilot finding repeats and the CodeRabbit one does not. Neither is unique. Two duplicates from different reviewers opened at the same instant are a tie: neither came first, so neither counts in `Repeats` or in `Unique`. That is why the two columns do not add up to 100%: the rest is the findings the reviewer opened first and another one repeated later, and the ties.
- **Who counts as another reviewer.** Each bot, by login, and each person, by login, even though people show up only in the `Peers` and `PR author` groups. A bot pointing twice at the same spot does not repeat anyone. A peer repeating another peer does count in the `Peers` row: two people saying the same thing is the repetition the column measures, and the row still names no one.

In the `--json`, the `reviewerScorecard` field has one entry per row, with counts instead of shares: `reviewer` (the bot's login, or `null` for the people groups), `kind` (`bot`, `peer` or `self`), `findings`, `prs`, `closure` (the count per state, without bot replies, `total` and `repliedWithoutVerdict`), `resolvedChangedLine`, `resolvedUnchanged`, `changedCode`, `classified`, `severe`, `severeIgnored`, `repeats` and `unique`. The last two count classified findings, so, like `severe`, they are 0 only when no finding is classified, not even in the cache: with `--no-classify`, the themes an earlier run left in the cache count.

### Scorecard by PR author {#by-pr-author}

With agents writing PRs, an AI reviewer more and more reviews another agent's code, often from its own vendor. This section splits the scorecard by who wrote the PR, so you can see whether a bot is listened to as much on agents' PRs as on people's, and how its vendor's reviewer does on its own agent's PRs.

```markdown
## Scorecard by PR author

…

PRs in the window: 80 by people, 25 with an agent (claude 18, copilot 7), 12 by automation.

| Reviewer | Findings on people's PRs | Changed the code | Findings on agents' PRs | Changed the code | Same product | Changed the code |
|---|---|---|---|---|---|---|
| `coderabbitai[bot]` | 90 | 55% | 30 | 47% | — | — |
| Peers | 70 | 72% | 26 | 65% | — | — |
| `claude[bot]` | 10 | 60% | 22 | 41% | 15 | 33% |
```

- **What makes a PR an agent's.** The author is an agent's bot (`copilot-swe-agent` for Copilot's coding agent, `claude` for Claude), or a commit read by the `scan` credits an agent: a `Co-Authored-By` with `noreply@anthropic.com` or a "Generated with [Claude Code]" line, or a co-author with Copilot's `…+Copilot@users.noreply.github.com` address. Other bots' PRs (Dependabot, Renovate) count as automation and stay out of the table. The rest is people's. An agent enters the list only with an official source or GitHub's own data for it.
- **An estimate, from declared signals.** A squash merge keeps only the final commit, and anyone can remove a trailer, so some PRs counted as people's were written with an agent. The signals are not verified either: a trailer written by hand counts as an agent's. Both directions make the split an estimate.
- **Same product.** For a reviewer bot made by an agent's vendor (`claude[bot]` for Claude, `copilot-pull-request-reviewer[bot]` for Copilot), the findings on PRs written by that same vendor's agent, and how many changed the code. A PR with signals of two agents counts for both, here and in the count by product. Other reviewers show `—`.
- **Changed the code.** As the scorecard counts it: fixed, resolved with the line changed and changed without a record, without bot replies.
- **What is read.** The `scan` asks GitHub for the message of the last 100 commits of each PR, the same commits it already reads, which costs no extra rate limit points, and keeps in the cache only the co-author and "Generated with" lines, never the rest of the message. A PR read by an older version has none of this and stays out of the cut: a line says how many, and `apontiq scan --refresh` reads them again.
- **No names.** The rows are the scorecard's: bots by login and people grouped. The PR author is never shown.

In the `--json`, `byPrAuthor` has `pullRequests` (`person`, `agent` and `automation`), `withoutAuthorKind`, `agentProducts` (`product` and `pullRequests`) and `rows`: `reviewer`, `kind`, `product`, and `person`, `agent` and `sameProduct` (`null` for a reviewer without a product), each with `findings`, `prs`, `changedCode` and `percent`.

### Cost per finding that changed the code {#bot-costs}

Every bot vendor shows its own acceptance rate, and AI review is now billed by use. This section puts the bots of the scorecard side by side by what a finding the team used costs, with the price your team pays, which Apontiq has no way to know.

```markdown
## Cost per finding that changed the code

…

| Bot | PRs reviewed | Findings per PR | Changed the code | Price | Cost in the window | Cost per finding that changed the code |
|---|---|---|---|---|---|---|
| `coderabbitai[bot]` | 48 | 2.5 | 64 (53%) | 30 per month | 177.41 (5.9 months) | 2.77 |
| `copilot-pull-request-reviewer[bot]` | 31 | 1.6 | 14 (28%) | 1.18 per PR | 36.58 | 2.61 |
```

- **A review is a PR.** `PRs reviewed` counts the merged PRs where the bot opened at least one finding, the same `PRs` of the scorecard. Vendors count reviews in different ways (one per push, one per request), and reading them would cost the `scan` more of GitHub's rate limit.
- **What changed the code.** The same `Changed the code` of the scorecard: fixed, resolved with the line changed and changed without a record, without bot replies.
- **The price comes from you.** `costs` in [`.apontiq.json`](/guide/configuration) takes, for each bot login, `{ "perPullRequest": <number> }` or `{ "perMonth": <number> }`. There is no built-in price list: prices change too often and depend on the contract. The numbers come out in the unit you wrote, with no currency.
- **Monthly price.** It counts from the bot's first finding in the window to the end of the window, so a bot turned on halfway through is not charged for the months before it.
- **Without a price.** The bot's row keeps the counts and shows `—` in the price columns. With no `costs` at all, a line says how to add one. A login in `costs` that matches no bot of the window is named in the section, to catch a typo, even when no bot opened a finding.
- **No finding changed the code.** The cost shows, and the cost per finding is `—`.

In the `--json`, `botCosts` has `configured`, `unmatched` (the logins of `costs` that match no bot) and `entries`: `bot`, `prs`, `findings`, `findingsPerPr`, `changedCode`, `changedCodePercent`, `price` (as in `costs`, or `null`), `months` (only with a monthly price), `cost` and `costPerChangedCode` (`null` without a price or with no finding that changed the code).

### Bot noise by path {#bot-noise}

Where a bot keeps pointing at the same theme in the same path and the team discards almost every finding, the report suggests an instruction for that bot's own configuration. It is the opposite of [`apontiq rules`](/commands/rules), which reinforces what the team does fix.

```markdown
## Bot noise by path

…

### `coderabbitai[bot]`: `naming-style` in `app/models/`

The team discarded 9 of 10 findings (the code changed in 1).

For CodeRabbit with `version: 3`, in `.coderabbit/instructions/apontiq-app-models-naming-style.md`. With an older `.coderabbit.yaml`, the same text goes in `reviews.path_instructions`, with the glob in `path` and the text in `instructions`:

---
id: apontiq-app-models-naming-style
paths:
  - "app/models/**"
---
In `app/models/**`, the team discarded 9 of 10 comments about naming, style, readability, dead code in the review history from Sep 8, 2026 to Dec 7, 2026. Point out this kind of issue here only when it is a defect, not a preference, and keep pointing out anything about security, secrets or customer data.
```

- **The cut.** One bot, one path (cut to 3 directories, as in the predicted review) and one theme, with at least 5 findings in the window and at most 20% of them changing the code, counted as `Changed the code` in the scorecard: fixed, resolved with the line changed or changed without a record. The rest (refused, resolved with the line intact, ignored) is discarded. The most discarded come first, up to 10.
- **Never a severe theme.** A severe theme, from the taxonomy or from `check.severeThemes`, never shows, however often it is discarded: Apontiq does not suggest silencing it. Neither do the `other` theme, files at the repository root and paths whose name has a character that does not fit in a glob.
- **Where the instruction goes.** For CodeRabbit, a document in `.coderabbit/instructions/` with the glob in `paths` (configuration `version: 3`), and the key of the older configuration. For Copilot code review, a file in `.github/instructions/` with `applyTo` and `excludeAgent: "cloud-agent"`, so that Copilot's coding agent does not read it. For any other bot, the instruction and the glob, to put wherever that bot takes its configuration.
- **Narrow, never silence.** The instruction asks the bot to point out the theme in that path only when it is a defect, and to keep pointing out anything about security, secrets or customer data, because a theme's description can name something serious (a test with real customer data, in `wrong-test-setup`).
- **Only a suggestion.** The instruction has only Apontiq's text: the glob, the theme's description and the counts, never a review comment. `scan` does not write it anywhere: changing what a bot reviews is the team's decision, and `.github/` is a sensitive path.
- **Needs the themes.** Without the classifier, and with no theme in the cache, the section says so in one line. With themes and nothing above the cut, it says that too. It only shows up when some bot opened a finding.

In the `--json`, `botNoise` has `entries` (`bot`, `prefix`, `glob`, `name`, the base of the suggested file name, `theme`, `findings`, `discarded` and `accepted`) and `omitted`. The instruction text is not in the `--json`, because it changes with the CLI's language.

### Where only people point it out {#people-only}

By path, how much of what peers catch no bot caught. It helps decide where a person's review still pays off and where the bots already cover it.

```markdown
## Where only people point it out

…

| Path | Peer findings that changed the code | Only people | Severe | Repeated a bot |
|---|---|---|---|---|
| `app/billing/` | 5 | 4 (80%) | 1 | 2 |
```

- **Peer findings that changed the code:** peer findings in the path (cut to 3 directories, as in the predicted review) that changed the code, counted as `Changed the code` in the scorecard.
- **Only people:** of those, the ones with no bot in the same duplicate group of the PR (same theme, same file, lines at most 10 apart, as in `status`). Only threads with a theme are compared: a bot finding the classifier left without a theme does not count as coverage, so with threads still unclassified the column can count a finding a bot did point out. **Severe** counts the severe themes among them, `check.severeThemes` included.
- **Repeated a bot:** peer findings, whatever their closure, that came after a bot's on the same spot.
- **The cut:** at least 3 findings that only people pointed out, the most first, up to 10. The `other` theme and files at the repository root are left out.
- **Only peers, never by name.** The PR author commenting on their own PR does not count. Without the classifier, the section says it needs the themes. Without peers, it does not show.

In the `--json`, `peopleOnly` has `entries` (`prefix`, `peerChangedCode`, `peopleOnly`, `peopleOnlySevere`, `repeatedBot` and `percent`, the share of `peopleOnly` in `peerChangedCode`) and `omitted`.

### Themes

Each finding's theme comes from a taxonomy of 26 themes (`src/domain/taxonomy.ts`). Anything that does not fit becomes a suggested new label.

### Large PRs

From each PR, `scan` reads the first 100 threads, the first 20 comments of each thread and the last 100 commits. When a PR has more than that, the report says so right below the summary: "N PRs had more threads, comments or commits than the scan reads". In those PRs, a "Fixed in `<sha>`" or "Corrigido em `<sha>`" reply past the cut is not seen. `status`, `resolve` and `reply` read the whole PR.

### Predicted review by path

Lists the themes that appear at least 2× more in a directory than in the whole repository, for example "in `db/migrate`, 64% of threads are about migrations". The path needs at least 10 threads, and the theme at least 3. This is the basis of `apontiq preflight`.

## Team rules

This section shows the rules the team wrote for its agents and how often their theme came up in review afterward. It comes after the predicted review, and it is complete only when the scan runs inside a local clone of the analyzed repository (the `origin` remote must match `--repo`). Outside the clone, the section says it needs one, and the rest of the report comes out the same. In the `--json`, `teamRules` is then `{ "available": false, "reason": "no-local-clone", "repo": "owner/name" }`; when git cannot read the history, `reason` is `git-history-unreadable`, with `root` and `error`.

The same rule written in two files (AGENTS.md and CLAUDE.md) counts as two rules, each with its own added and removed dates: deleting it from one file does not remove it from the other. The history is read with fixed `a/` and `b/` prefixes, so a `diff.noprefix` in your git config does not get in the way.

```
## Team rules

Rules added to CLAUDE.md, AGENTS.md, the skills and `.claude/rules/`, read from the git history: 48 rules (6 removed later), 31 tied to a theme.

- AGENTS.md removed on Sep 30, 2026: 5 rules

- The rule "A comment does not state a fact about another file without a spec." came in on Aug 21, 2026 (CLAUDE.md, 3f2a9c1); the theme unverified-comment-claim went from 1% (3 of 290 threads) to 3.4% (10 of 294), over 60 days before and after.
- The rule "Batch the loads in resolvers." came in on Sep 2, 2026 (.claude/rules/graphql.md, 8d1e0b4); counting only the threads under `app/graphql/**`, the theme n-plus-1 went from 12% (5 of 41 threads) to 4.5% (2 of 44), over 60 days before and after.
```

- **Where the rules come from.** From the git history of `CLAUDE.md`, `AGENTS.md` (at the root or in subfolders), the skills in `.claude/skills/**/SKILL.md` and the rules by area in `.claude/rules/**/*.md`. The front matter of a file (the block that opens with `---` on the first line and closes at the next `---`, where `.claude/rules/` keeps its `paths`) is not read as a rule. Claude Code uses `paths` to decide when to load the file, and Apontiq reads it too, as it was in the commit that added each rule, to measure the effect (see **Effect**). [`preflight`](/commands/preflight) still matches a rule to a diff by the paths its text cites. Each bullet, numbered item or paragraph that a commit adds or edits becomes a rule, with the commit's date and short SHA. Headings, code blocks, tables, bare links, front matter keys and short lines are left out, and so is anything that is not a rule: an intro that ends in a colon ("In the billing service folder:"), a path on its own (`src/billing/invoice.ts`) and a command on its own (`npm test`, or a line that starts with `npm`, `npx`, `pnpm`, `yarn`, `just`, `make`, `cargo`, `go`, `bundle`, `rails`, `python`, `pip`, `uv` or `git`). "Run `npm test` before opening a PR" is still a rule. An edited rule counts as a new rule on the date of the edit, and the previous version is marked as removed.
- **Rule theme.** A structured call to the same classifier as the scan (`claude -p` or `codex exec`, with the same model), separate from the thread classification and in batches of 40 rules (with one progress line per batch, as with threads), links each rule to a taxonomy theme, to a new label (`other`, other) or to none (`nenhum`, none, for command descriptions and context). The result is cached by the hash of the rule text and the taxonomy version: the second run does not reclassify identical rules. Only the rules that were in force at some point in the scan window (added before its end and not removed before its start) go to the classifier: in a long history, rules removed months ago cost no call and stay out of the effect calculation. With `--no-classify`, only what was already in the cache shows up.
- **Effect.** For each rule with a theme, compares the theme's share of the classified threads in the 60 days before and the 60 days after the rule's date. The two windows shrink together to fit the scan period, so they always have the same length. Only rules with **at least 20 classified threads in each window** make it into the markdown; the others stay in the `--json`. The difference does not prove that the rule caused the change.
- **Rules with `paths`.** A rule from a `.claude/rules/` file with `paths` only loads for the files that match them, so its effect counts only the classified threads whose file matches one of its globs, in both windows. The globs follow Claude Code's syntax: `**` crosses folders, `*` and `?` stay inside one, and `{a,b}` picks one of the options. A rule for one folder is then measured on that folder, not diluted by the whole repository. The markdown shows the globs next to the rule. In a folder with little review, the rule may not reach the 20 threads per window and stays only in the `--json`.

When no rule has enough threads, the section says so: "_No rule has enough data: each window needs at least 20 classified threads._". When a commit deletes an entire rules file (detected in the history, not by a heuristic), its removals are grouped into one line, "AGENTS.md removed on Sep 30, 2026: 5 rules", instead of just inflating the count of removed rules. In the `--json`, the `teamRules` field carries `deletedFiles` (`file`, `removedAt`, `rules`), `unclassifiedInWindow` and every rule, with `file`, `sha`, `addedAt`, `removedAt`, `fileDeleted`, `paths` (the globs of the front matter, empty when the rule has none), `theme`, `newLabel` and `effect` (`windowDays`, and `before` and `after` with `threads`, `themeThreads` and `share`).

## Bot configuration changes {#bot-config}

The [bot noise](#bot-noise) section suggests an instruction for a bot that the team almost always discards in one path. This section closes the loop: after the team commits a review instruction, did the bot stop pointing out what the team discards there? It comes after the team rules and, like them, needs the scan to run inside a local clone of the analyzed repository.

```
## Bot configuration changes

…

- `.coderabbit/instructions/apontiq-app-models-naming-style.md` created on Oct 1, 2026 (1a2b3c4), for `coderabbitai[bot]` under `app/models/**`: 24 findings before, 92% discarded; 6 after, 50% discarded, over 60 days before and after.
- `.github/instructions/review.instructions.md` changed on Nov 1, 2026 (5d6e7f8), for `copilot-pull-request-reviewer[bot]` under `lib/**`, `spec/**`: not enough findings before to measure (3, at least 5).
```

- **Which files.** The two formats the bot noise section suggests, read from the git history with no network and no model:
  - CodeRabbit's `.coderabbit/instructions/**/*.md`, with the globs of `paths` in the front matter;
  - Copilot code review's `.github/instructions/**/*.instructions.md`, with the globs of `applyTo`. A file with `excludeAgent: "code-review"` is left out, because Copilot's review does not read it.

  A file without globs is left out too. The configuration in `.coderabbit.yaml` (`reviews.path_instructions`) and in the vendors' dashboards stays out of this first version.
- **Which changes.** The history is read along the first parents of the checked-out branch, so each change starts from the state its parent had, and a merge counts on the day it lands. Each commit in the scan window that creates an instruction (`created`), edits it (`changed`) or deletes it or makes it stop applying (`removed`). For a creation, the effect counts the files under the new globs; for a removal, under the old ones; for a change, under both.
- **Effect.** The bot's findings in the files the globs cover, in the 60 days before and the 60 days after the commit, and the share the team discarded: the code did not change, as `Changed the code` counts it in the scorecard. The two windows shrink together to fit the scan period, as in the team rules. The effect shows with **at least 5 findings in the window before**, the bot noise cut. There is no minimum after: a bot that stopped pointing out there is exactly the sign that the change worked.
- **Not proof.** The difference does not prove the change caused it: the code under the globs may have changed too.

Outside a clone, the section says how to read it, as the team rules do. In a shallow clone, such as the one `actions/checkout` makes by default, the oldest commit shows every instruction as created, so the section asks for `git fetch --unshallow` instead of measuring. In the `--json`, `botConfig` has `windowDays`, `minFindings` and `changes`: `file`, `bot`, `sha`, `at`, `change` (`created`, `changed` or `removed`), `globs` and `effect` (`windowDays`, `enoughData`, and `before` and `after`, each with `findings`, `discarded` and `percent`, the discarded share).

## Preflight measurement {#preflight-measurement}

The last section measures `apontiq preflight`: do the predicted themes still come up in review?

```
## Preflight

7 of 120 merged PRs went through preflight: [#812](https://github.com/owner/name/pull/812), [#809](https://github.com/owner/name/pull/809), …

**Predicted themes that came up:** 3 of 11 predicted themes (27%) showed up in review anyway.

| Theme | Paths | With preflight | Without preflight (baseline) | |
|---|---|---|---|---|
| schema-migration | `db/migrate` | 1 of 5 PRs (20%) | 14 of 22 PRs (64%) | |
| tenant-authorization | `app/graphql/mutations` | 2 of 4 PRs (50%) | 9 of 17 PRs (53%) | not enough data |
```

The scan reads the runs recorded in `preflight-runs.json` in the cache and links each merged PR in the window to the latest run before the merge, by the PR's source branch or by a head SHA that is one of the PR's commits (the branch name survives a rebase; the SHA survives a renamed branch). For those PRs, it compares the predicted themes with the themes of the classified threads the PR received.

- **Predicted themes that came up.** How many of the predicted themes appeared in review anyway, across the PRs with preflight.
- **Per predicted theme.** In how many PRs with preflight the theme still appeared in a thread on the predicted paths, against the baseline: the PRs without preflight that received classified threads on those same paths, and in how many of them the theme appeared. Every percentage comes with the count next to it. Because the scan does not read the PRs' files, the baseline only sees PRs that received some thread on the path.
- **Not enough data.** With fewer than 5 PRs on either side, the row is marked `not enough data`; with fewer than 5 PRs with preflight in total, the section warns that no conclusion is possible yet.

With no recorded run, the section is a single line telling you to run `apontiq preflight` before opening PRs. With runs but no matched merged PR, it says so instead of showing empty numbers. In the `--json`, the `preflight` field carries `runs`, `pullRequests`, `withPreflight` (per PR: `number`, `url`, `runAt`, `predicted`, `received`, `hits`), `predicted`, `hits`, `themes` (per theme: `theme`, `prefixes`, `withPreflight`, and `baseline` with `prs` and `appeared`, and `enoughData`) and `minSample`.
