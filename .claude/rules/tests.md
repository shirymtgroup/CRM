---
paths:
  - "**/*.test.{ts,tsx,mjs}"
  - "apps/web/e2e/**"
  - "apps/web/src/test/**"
---

# Tests

- Choose the lowest level that can show the fault: `packages/domain`, `supabase/tests`, Vitest, then `apps/web/e2e`.
- For a bug, see the new test fail before the fix.
- Find elements by role and name, as a person would. The name of the test is the behaviour, with its rule id if it has one.
- Vitest screens use the fake client and providers of `apps/web/src/test`. A browser test that meets an unknown request, a
  console warning or a CSP violation fails by design: teach `e2e/fake/` the request, with the rule the database applies.
- The browser tests' clock stands at 14 December 2026, 11:00 in Jerusalem.
- `tools/repo-rules` checks the repository itself. Its lists of exceptions carry a reason per entry; shortening one is
  always welcome, adding to one needs the reason.
