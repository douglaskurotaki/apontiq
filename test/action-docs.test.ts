import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const ROOT = new URL("../", import.meta.url);
const DOCS = ["README.md", "README.pt-BR.md", "site/github-action.md", "site/pt-BR/github-action.md"];
const { version } = JSON.parse(readFileSync(new URL("package.json", ROOT), "utf8")) as { version: string };

/** Every `douglaskurotaki/apontiq@<ref>` in the text, with the `# vX.Y.Z` comment that may follow it. */
function actionRefs(text: string): { ref: string; comment: string | undefined }[] {
  return [...text.matchAll(/douglaskurotaki\/apontiq@([^\s`'"]+)(?:[ \t]+#[ \t]*(\S+))?/g)].map((match) => ({
    ref: match[1]!,
    comment: match[2],
  }));
}

describe("Action examples in the docs", () => {
  for (const doc of DOCS) {
    it(`${doc} pins the Action to the package version or to a commit SHA`, () => {
      const refs = actionRefs(readFileSync(new URL(doc, ROOT), "utf8"));
      assert.ok(refs.length > 0, `${doc} has no douglaskurotaki/apontiq@<ref>`);
      for (const { ref, comment } of refs) {
        if (/^[0-9a-f]{40}$/.test(ref)) {
          assert.match(comment ?? "", /^v\d+\.\d+\.\d+$/, `${doc}: the SHA ${ref} needs a "# vX.Y.Z" comment`);
        } else {
          assert.equal(ref, `v${version}`, `${doc}: @${ref} must be the package version, v${version}`);
        }
      }
    });
  }
});

const PRIVATE_AND_PUBLIC = ["site/github-action.md", "site/pt-BR/github-action.md"];
const OWN_WORKFLOW = ".github/workflows/apontiq.yml";

/** The workflows a page shows: every yaml block that listens to `pull_request`. */
function workflowExamples(text: string): string[] {
  return [...text.matchAll(/```yaml\n([\s\S]*?)```/g)].map((match) => match[1]!).filter((yaml) => /^ {2}pull_request:$/m.test(yaml));
}

/** The status belongs to the commit, so without a run the `success` of the old base stands on the new one (#267). */
function assertRunsOnBaseChange(yaml: string, name: string): void {
  const types = /^ {2}pull_request:\n {4}types: \[([^\]]*)\]/m.exec(yaml)?.[1]?.split(", ") ?? [];
  assert.ok(types.includes("edited"), `${name}: pull_request does not listen to "edited"`);
  if (/^ {4}if:/m.test(yaml)) {
    assert.match(yaml, /^ {8}github\.event\.changes\.base\.ref\.from != '' \|\|$/m, `${name}: the job skips a base change`);
  }
}

describe("Action workflows on a base change", () => {
  for (const doc of PRIVATE_AND_PUBLIC) {
    it(`${doc} runs the private and the public workflow`, () => {
      const examples = workflowExamples(readFileSync(new URL(doc, ROOT), "utf8"));
      assert.equal(examples.length, 2);
      examples.forEach((yaml, index) => assertRunsOnBaseChange(yaml, `${doc}, workflow ${index + 1}`));
      assert.equal(examples.filter((yaml) => /^ {4}if:/m.test(yaml)).length, 1);
    });
  }

  it(`${OWN_WORKFLOW} runs`, () => {
    assertRunsOnBaseChange(readFileSync(new URL(OWN_WORKFLOW, ROOT), "utf8"), OWN_WORKFLOW);
  });
});
