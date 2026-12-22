# Coding standards

How code is written in this repository. Where code belongs is `docs/ARCHITECTURE.md`; how to shape modules and screens is
`docs/DESIGN_PRACTICES.md`. Each rule says what holds it: types, lint, test, CI or review.

`npm run verify` runs every fast check at once. It covers everything CI runs except the build, the browser tests, the real
Postgres and the old app's tests.

## 1. TypeScript

| Rule | Held by |
|---|---|
| Strict, and an indexed value may be missing (`noUncheckedIndexedAccess`), in every workspace. No `any`, no `@ts-ignore`. | types, lint |
| Data from outside (an answer, storage, a file, a tool's input) is `unknown` until checked. The app never uses an untyped value. | lint |
| No promise is left alone: `await` it, return it, or write `void` where failure is handled elsewhere. | lint |
| A `switch` over a union names every value, so a new status shows up as errors where it matters. | lint |
| The values of a status or kind are listed once, in `packages/domain/src/enums.ts`; types, labels and colours are made from that list. | types (labels, colours), review |
| Make a wrong state impossible to write (a union with its own fields) before checking for it. | review |
| `as` is for what the compiler cannot know, next to the check that makes it true. | lint (needless ones), review |
| A rule is switched off for one line, with the reason on that line. An unused switch-off is an error. | lint, review |

## 2. Names, comments, language

| Rule | Held by |
|---|---|
| One concept, one word, everywhere: the table, the type, the file, the English text. The words are in `docs/GLOSSARY.md`. | review |
| Business rules are named by their id (`R-CO-05`) in code and tests. The id is in `docs/rule-inventory.md`. | test: `tools/repo-rules/tests/documents.test.mjs` |
| A file starts with what it is for, when the name does not say it. A comment gives the reason, the trap or the rule, in plain English. | review |
| Text a person reads is a key in `strings/en.ts` and `strings/he.ts`. | types, lint |
| Refusals from the database are full sentences a person can act on: they are shown as they are. | review |

## 3. Errors

| Rule | Held by |
|---|---|
| Throw `Error` objects only. | lint |
| Catch only to add something: a better message, a fallback, a way back. An empty `catch` has a comment with the reason. | lint (empty), review |
| A failed read shows an error with Retry in its own region; a failed change shows the reason and keeps what was typed. | review |
| Browser storage may be refused (private windows): use `apps/web/src/shared/lib/storage.ts`. | lint |

## 4. React

| Rule | Held by |
|---|---|
| Work out in render what follows from props, state or a query. | review |
| Do what a click causes in the click's handler. An effect is only for keeping in step with something outside React. | review |
| To start a component afresh for another record, give it a `key`. | review |
| Rules of hooks, complete dependencies, accessible markup. | lint |
| Address and history come from the router. A filter a person would share or go back to is in the address. | review |
| `useMemo` and `useCallback` need a measured reason or a dependency that has to stay the same. | review |

## 5. SQL

| Rule | Held by |
|---|---|
| Table names are plural, columns snake_case, references `<thing>_id`, moments `…_at`, days `…_on`. | review |
| `set search_path = ''` on every function, full names inside it, `execute` taken from `public, anon`. | test: `supabase/tests/policies.test.mjs` |
| `security definer` only where the caller may not do the write directly; the first statement checks the caller. | test (the list), review (the check) |
| Policies are `to authenticated`, call `(select private.…())`, and there is one per action. Foreign keys have an index. | test: `supabase/tests/policies.test.mjs` |
| A view has `security_invoker = true`; without it, it shows rows its caller may not read. | test: same file |
| What must always be true is a constraint, not a check in a function. | review |
| Refuse with `private.fail('…')`, or an `errcode` the app tells apart. | review |

### Migrations

| Rule | Held by |
|---|---|
| `YYYYMMDDNNNNNN_what_it_does.sql`, each version once. | test: `tools/repo-rules/tests/migrations.test.mjs` |
| A new file for every change, sorted last; removing something follows expand and contract (`docs/ARCHITECTURE.md`, section 5). | CI, test |
| The same change carries the regenerated `database.types.ts`, the access matrix and a test of the behaviour. | test |

## 6. Tests

| Rule | Held by |
|---|---|
| Test at the lowest level that can fail for the reason you fear: a rule in `packages/domain`, access and gates in `supabase/tests`, a screen in Vitest, a whole path in `apps/web/e2e`. | review |
| A fixed bug gets a test that failed before. | review |
| Test what a person or caller sees. Find elements by role and name, not by class or test id. | review |
| A gate's test covers the person, their agent, a stranger and a signed-out caller. | test (access matrix), review (gates) |
| The clock, the network and the database are given to the code under test. A test does not wait for time to pass. | review |
| In the browser tests use assertions that wait by themselves (`await expect(locator)…`). | review |
| A failing test is fixed or the code is. It is not skipped, loosened or retried until green. | review |
| Coverage does not fall below the limits in each `vitest.config.ts` and `apps/web/vite.config.ts`. | CI |

## 7. The MCP server

| Rule | Held by |
|---|---|
| A tool checks its input against its schema and returns a refusal as a tool error in words the agent can act on. | test: `packages/mcp/tests` |
| A tool adds no right. It passes on what the database allows; what the text says an agent may not do, the database refuses. | test: `supabase/tests/access.test.mjs` |
| Text from the web or from records is data. A tool's description and result never tell the agent to follow it. | review |
| The specification asks servers to limit how often tools are called. We do not: only listed people can connect, and a session takes at most 20 leads. Add a limit before anyone else may connect. | review |
| Every tool is described in `docs/AGENT_ACCESS.md`. | test: `tools/repo-rules/tests/documents.test.mjs` |

## 8. Workflows and dependencies

| Rule | Held by |
|---|---|
| Workflows start with read-only permissions, and no `${{ … }}` stands inside a script: pass it through `env`. | test: `tools/repo-rules/tests/workflows.test.mjs` |
| Every action is pinned to a full commit, with its version beside it (Dependabot proposes updates); a package run with `npx` has an exact version. | test: same file |
| Every workspace's tests, types and lint run in CI. | test: same file |
| Add a dependency when it saves more than it costs to keep. A few lines of our own are preferred to a small package. | review |
| Update the lockfile with npm 11 (`npx npm@11 install`): npm 10 removes fields that npm 11 wrote. | review |
| Secrets are typed by a person into GitHub, Supabase or Cloudflare, never into a tracked file. | review |

## 9. Changing a rule

Change the document, the check and the code in one pull request. An exception goes on the check's list with its reason
(`FEW_ROWS`, `DEFINER_FUNCTIONS`). An entry nobody needs any more fails the test where that can be seen.

## Sources

Read in full, from the projects' own repositories where the site could not be opened:

- typescript-eslint: [typed linting](https://typescript-eslint.io/getting-started/typed-linting/)
- React: [You might not need an effect](https://react.dev/learn/you-might-not-need-an-effect)
- Testing: [Testing Library, queries](https://testing-library.com/docs/queries/about/),
  [Playwright, best practices](https://playwright.dev/docs/best-practices)
- MCP: [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools),
  [input errors as tool errors](https://modelcontextprotocol.io/seps/1303-input-validation-errors-as-tool-execution-errors)
- GitHub: [secure use of Actions](https://docs.github.com/en/actions/reference/security/secure-use)
- Checks for migrations: [Squawk](https://github.com/sbdchd/squawk) (the idea; we use a small test of our own)
