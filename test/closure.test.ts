import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { citesPrCommit, closureOf, hasPersonReplies, reviewerKind } from "../src/domain/closure.ts";
import { toRows } from "../src/report/aggregate.ts";
import { createCache } from "../src/store/cache.ts";
import { comment, pullRequest, thread } from "./fixtures.ts";

const SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const SHAS = [SHA];
/** PR by ana; the commit was pushed by carla, who is not the PR author. */
const PR = { author: "ana", commitShas: SHAS, commitAuthors: { [SHA]: "carla" } };

describe("reviewerKind", () => {
  it("tells bots, the PR author and peers apart", () => {
    assert.equal(reviewerKind(comment("coderabbitai", "x", { authorIsBot: true }), "ana"), "bot");
    assert.equal(reviewerKind(comment("renovate[bot]", "x"), "ana"), "bot");
    assert.equal(reviewerKind(comment("ana", "x"), "ana"), "self");
    assert.equal(reviewerKind(comment("bruno", "x"), "ana"), "peer");
  });
});

describe("hasPersonReplies", () => {
  const bot = (login: string, body: string) => comment(login, body, { authorIsBot: true });

  it("counts a reply from any person, the reviewer included", () => {
    assert.equal(hasPersonReplies(thread([bot("coderabbitai", "x"), comment("ana", "ok")]), "ana"), true);
    assert.equal(hasPersonReplies(thread([comment("bruno", "x"), comment("bruno", "e aí?")]), "ana"), true);
  });

  it("ignores the opening comment and replies from bots", () => {
    assert.equal(hasPersonReplies(thread([comment("bruno", "x")]), "ana"), false);
    assert.equal(hasPersonReplies(thread([bot("coderabbitai", "x"), bot("coderabbitai", "Addressed in commit 1234567")]), "ana"), false);
    assert.equal(hasPersonReplies(thread([comment("bruno", "x"), comment("renovate[bot]", "rebased")]), "ana"), false);
  });
});

describe("citesPrCommit", () => {
  it("matches short SHAs, full SHAs and commit URLs of the PR", () => {
    assert.equal(citesPrCommit("Corrigido em a1b2c3d", SHAS), true);
    assert.equal(citesPrCommit("fixed: A1B2C3D4E5F60718293A4B5C6D7E8F9012345678", SHAS), true);
    assert.equal(citesPrCommit("https://github.com/acme/api/pull/1/commits/a1b2c3d4e5f6", SHAS), true);
  });

  it("ignores hex that is not a commit of the PR", () => {
    assert.equal(citesPrCommit("Corrigido em ffffff0", SHAS), false);
    assert.equal(citesPrCommit("cor #abc123 no css", SHAS), false);
  });
});

describe("closureOf", () => {
  it("is fixed when the PR author cites a PR commit, whatever the verdict", () => {
    const t = thread([comment("bot", "N+1 aqui"), comment("ana", "Feito em a1b2c3d")]);
    assert.equal(closureOf(t, PR, "ambiguous"), "fixed");
  });

  it("is fixed when the author of the cited commit cites it, even if someone else opened the PR", () => {
    const t = thread([comment("bruno", "N+1 aqui"), comment("carla", "Feito em a1b2c3d")]);
    assert.equal(closureOf(t, PR), "fixed");
  });

  it("matches the logins regardless of case", () => {
    const t = thread([comment("bruno", "N+1 aqui"), comment("Carla", "Feito em a1b2c3d")]);
    assert.equal(closureOf(t, PR), "fixed");
  });

  it("leaves a SHA cited by the thread's reviewer to the verdict", () => {
    const t = thread([comment("bruno", "N+1 aqui"), comment("bruno", "ainda quebra em a1b2c3d")]);
    assert.equal(closureOf(t, PR), "ignored");
    assert.equal(closureOf(t, PR, "refused"), "refused");
  });

  it("never lets a bot close with a SHA, not even a bot that authored the PR", () => {
    const opening = comment("bruno", "N+1 aqui");
    const bot = comment("coderabbitai", "Veja a1b2c3d", { authorIsBot: true });
    assert.equal(closureOf(thread([opening, bot]), PR), "ignored");
    const botPr = { author: "dependabot", commitShas: SHAS, commitAuthors: { [SHA]: "dependabot" } };
    const dependabot = comment("dependabot", "Atualizado em a1b2c3d", { authorIsBot: true });
    assert.equal(closureOf(thread([opening, dependabot]), botPr), "ignored");
    assert.equal(closureOf(thread([opening, comment("renovate[bot]", "a1b2c3d")]), { ...PR, author: "renovate[bot]" }), "ignored");
  });

  it("never counts the opening comment, even when the PR author opened the thread citing a SHA", () => {
    assert.equal(closureOf(thread([comment("ana", "olhar a1b2c3d de novo")]), PR), "ignored");
  });

  it("never matches the ghost account of deleted users", () => {
    const t = thread([comment("bruno", "N+1 aqui"), comment("ghost", "Feito em a1b2c3d")]);
    assert.equal(closureOf(t, { ...PR, author: "ghost" }), "ignored");
  });

  it("lets only the PR author close when the commit author is unknown (no linked account, or an older cache)", () => {
    const legacy = { author: "ana", commitShas: SHAS };
    assert.equal(closureOf(thread([comment("bruno", "x"), comment("ana", "Feito em a1b2c3d")]), legacy), "fixed");
    assert.equal(closureOf(thread([comment("bruno", "x"), comment("carla", "Feito em a1b2c3d")]), legacy), "ignored");
  });

  it("uses the verdict for replies without a SHA", () => {
    const t = thread([comment("bot", "N+1 aqui"), comment("ana", "não vou mudar, o lote é pequeno")]);
    assert.equal(closureOf(t, PR, "refused"), "refused");
    assert.equal(closureOf(t, PR, "accepted"), "fixed");
  });

  it("falls back to the thread flags when nobody decided", () => {
    const opening = comment("bot", "N+1 aqui");
    assert.equal(closureOf(thread([opening], { isResolved: true }), PR), "resolved_without_record");
    assert.equal(closureOf(thread([opening], { isOutdated: true }), PR), "changed_without_record");
    assert.equal(closureOf(thread([opening]), PR), "ignored");
    assert.equal(closureOf(thread([opening, comment("ana", "?")]), PR, "ambiguous"), "ignored");
  });

  it("ignores a verdict on a thread with no replies", () => {
    assert.equal(closureOf(thread([comment("bot", "N+1 aqui")]), PR, "accepted"), "ignored");
  });
});

describe("closure over a pull-requests.json written before commit authors", () => {
  it("reads the old entry and lets only the PR author close by SHA", async () => {
    const dir = await mkdtemp(join(tmpdir(), "apontiq-old-cache-"));
    try {
      const pr = pullRequest(3, [
        thread([comment("bruno", "N+1 aqui"), comment("ana", "Feito em a1b2c3d")], { id: "T_AUTHOR" }),
        thread([comment("bruno", "N+1 ali"), comment("carla", "Feito em a1b2c3d")], { id: "T_OTHER" }),
      ]);
      const { commitAuthors: _, ...old } = pr;
      await writeFile(join(dir, "pull-requests.json"), JSON.stringify([old]));
      const loaded = await createCache(dir).loadPullRequests();
      assert.equal(loaded![0]!.commitAuthors, undefined);
      assert.deepEqual(toRows(loaded!, new Map()).map((row) => row.closure), ["fixed", "ignored"]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
