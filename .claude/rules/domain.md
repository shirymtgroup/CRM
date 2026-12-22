---
paths:
  - "packages/domain/**"
---

# Pure rules

- Code here runs in the browser, in Node and in Deno: plain input, plain output, `now` as an argument.
- Value lists live in `enums.ts` and are repeated as check constraints in the database. Change both together
  (`supabase/tests/contract.test.mjs` compares them).
- Name the business rule (`R-…`, `docs/rule-inventory.md`) in the comment and the test. A rule that changes is changed in
  the inventory first.
- Coverage is complete here: test each edge of each rule, not one example.
- `computeScore` must keep agreeing with the old app: `npm test -w tools/score-parity`.
