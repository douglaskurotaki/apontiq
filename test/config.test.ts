import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ConfigError, parseConfig, unknownConfigKeys } from "../src/config.ts";
import { messagesFor } from "../src/i18n/language.ts";

function errorOf(raw: unknown): string {
  try {
    parseConfig(raw);
  } catch (error) {
    assert.ok(error instanceof ConfigError);
    return error.text(messagesFor("en"));
  }
  return assert.fail("parseConfig accepted the config");
}

describe(".apontiq.json keys", () => {
  it("rejects a check key it does not know, because the closure gate cannot honor it", () => {
    assert.equal(errorOf({ check: { silentSevereResolve: "pending", algoNovo: true } }), 'Invalid .apontiq.json: unknown key "check.algoNovo".');
  });

  it("teaches every new name at once to a config from before 0.7.0", () => {
    const old = { graveThemes: ["n-mais-1"], check: { mode: "bloqueio", silentGraveResolve: "pendente", graveResolvers: ["ana"] } };
    const error = errorOf(old);
    for (const part of [
      '"graveThemes" is now "check.severeThemes"',
      'remove "check.mode"',
      '"check.silentGraveResolve" is now "check.silentSevereResolve"',
      '"check.graveResolvers" is now "check.severeResolvers"',
    ]) assert.ok(error.includes(part), error);
    assert.throws(() => parseConfig(old), /"graveThemes" agora é "check.severeThemes".*tire "check.mode"/);
    assert.deepEqual(unknownConfigKeys(old), []);
  });

  it("still ignores an unknown key inside the options the gate does not read", () => {
    assert.doesNotThrow(() => parseConfig({ preflight: { algoNovo: 1 }, run: { algoNovo: 1 }, classifier: { algoNovo: 1 } }));
  });

  it("lists the top-level keys this version does not read", () => {
    assert.deepEqual(unknownConfigKeys({ check: {}, costs: {}, algoNovo: 1, outra: 2 }), ["algoNovo", "outra"]);
    assert.deepEqual(unknownConfigKeys({ check: {} }), []);
    assert.deepEqual(unknownConfigKeys([1]), []);
  });
});
