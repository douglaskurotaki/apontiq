/**
 * What to check for each theme, in English, for the preflight brief. The pt-BR
 * text is the taxonomy's own description, which also goes into the classifier
 * prompt and must not change with the language (ADR-0011).
 */
export const THEME_DESCRIPTIONS_EN: Readonly<Record<string, string>> = {
  "weak-test": "no test fails if the behavior changes: a weak or only negative assertion, a test that would pass with the wrong code",
  "missing-test-case": "a branch, edge case or error path has no test",
  "missing-test-file": "a new class or module without its matching test file",
  "wrong-test-setup": "wrong fixture, factory or stub; a brittle or flaky test; real customer data in the test",
  "unverified-comment-claim": "a code comment states a fact about another file or behavior with no test that guarantees it",
  "outdated-comment": "a comment or doc contradicts the code, repeats the code or cites a PR, ticket or measurement that will go stale",
  "incorrect-pr-description": "the PR description states something false or incomplete",
  "n-plus-1": "N+1, one query per item, a query inside a loop or resolver",
  "missing-limit": "input, batch, loop or pagination without a limit",
  "schema-migration": "dangerous migration (lock on a large table, a change that is not instant), hand-edited schema, missing index",
  "incorrect-query": "query with a wrong result: join, filter, ordering or a missing column",
  "race-or-lock": "race condition, missing or wrong lock, deadlock, dependence on arrival order",
  "transaction-side-effect": "side effect before the commit, partial failure, skipped callbacks, lack of idempotency",
  "tenant-authorization": "missing authorization, leak between accounts or tenants, wrong access scope, existence oracle",
  "secret-or-sensitive-data": "secret or personal data in code, log, response or test",
  "breaking-contract": "a change that breaks an API, schema or payload for existing clients",
  "input-validation": "invalid, null or inverted input becomes a 500 error or a silent failure",
  "nil-or-edge-case": "error on nil/null, an empty collection or an unexpected value at runtime",
  "swallowed-error": "swallowed error, wrong error type, a mix of return-value and exception patterns",
  "external-timeout-retry": "external call without a timeout, a retry that ties up a worker or process",
  "rollout-flag-deploy": "feature flag (default, reading), deploy order, compatibility between versions, backfill",
  "logging-metrics": "missing or wrong log, metric or observability",
  "architecture-convention": "wrong layer or folder, team pattern not followed",
  "duplication-reuse": "duplicates something that already exists; should reuse an existing class, enum or helper",
  "naming-style": "naming, style, readability, dead code",
  "incorrect-logic": "business rule implemented wrong (calculation, condition, state) that fits none of the themes above",
};
