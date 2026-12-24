# Architecture rules

How the parts of the CRM fit together, and which side of a line new code belongs on. The picture and the reasons for the
big choices are in `docs/REWRITE_PLAN.md`, section 3. How to write the code is `docs/CODING_STANDARDS.md`; how to shape a
module and a screen is `docs/DESIGN_PRACTICES.md`.

Each rule says what holds it: **types** (the compiler), **lint** (ESLint), **test** (with the file), **CI**, or **review**
(a person or an agent has to think). When a rule turns out to be checkable, move it out of review.

## 1. The database is the backend

| Rule | Held by |
|---|---|
| There is no server of ours. The browser and the MCP server call Supabase as the signed-in person. | review |
| A rule that protects data or has legal weight is in the database: a policy, a constraint, a gate function or a trigger. The app may check it too, to be helpful, never instead. Anyone with a token can skip the app. | review; `supabase/tests` per gate |
| A change that has a gate goes through the gate. A plain edit (a contact, a note, a task) goes straight to the table. | test: `supabase/tests/policies.test.mjs` |
| Every table is in the access matrix, which states what each kind of caller may do. | test: `supabase/tests/policies.test.mjs` |
| Agents add and propose. The database refuses their decisions, approvals, sends, moves and deletes. | test: `supabase/tests/access.test.mjs` |
| What the browser may not do (fetch other sites, hold the secret key) is a Supabase function, and only that. | review |

Where a new rule goes: does it calculate from its input alone → `packages/domain`. Must it hold whoever calls → the
database. Does it only make the screen nicer → the web app. A rule needed in both TypeScript and SQL is written twice on
purpose, and a test compares the two (`supabase/tests/contract.test.mjs` does this for the lists of values).

**Where we differ from Supabase's advice.** Supabase says never to create a `SECURITY DEFINER` function in an exposed
schema, because anyone can call it with its owner's rights. Our gates are meant to be called from outside, so they are in `public`. In return each one checks its caller
first, has an empty search path, is closed to signed-out callers, and is named with its reason in `DEFINER_FUNCTIONS`.

## 2. Which part may use which

```
apps/web  ──►  packages/domain  ◄──  packages/mcp  ◄──  supabase/functions/mcp
   │                                      │
   └──────────►   Supabase (supabase/migrations)   ◄──┘
```

| Rule | Held by |
|---|---|
| `packages/domain` is pure: no input or output, no clock, no random, no imports. `now` is an argument. | lint |
| `packages/mcp` has no dependencies and no runtime of its own (it runs in Deno and in Node); it reaches the domain only through `domain.ts`. | lint |
| The tables, functions and arguments the MCP server names exist, and a signed-in caller may use them. | test: `supabase/tests/contract.test.mjs` |
| The generated database types match the migrations. | test: `supabase/tests/contract.test.mjs` |
| `tools/` are one-time scripts: nothing imports them. | review |
| The old app (`client/`, `server/`, `shared/`) is frozen. | review |

## 3. Inside the web app

`src/shared` knows no area, `src/features/<area>` knows `shared` and the public surface of other areas, `src/app` puts them
together. In an area, `api.ts` holds every read and write.

| Rule | Held by |
|---|---|
| Imports go one way: `app` → `features` → `shared`. | lint |
| Only an area's `api.ts` imports the Supabase client. | lint |
| The public surface of an area is its `index.ts`, `components/` and `hooks/`; other files are private. | lint, and test: `tools/repo-rules/tests/architecture.test.mjs` |
| An `index.ts` exports queries, actions and types, not components: pages are loaded on demand, and an index that pulls components in puts them in everyone's first download. | review |
| No file imports itself in a circle. | test: same file |
| Areas do not depend on each other in a circle, directly or through others. | test: same file |
| Every `api.ts` has a test; every component file of `shared/ui` has a story. | test: same file |

From the bottom up, the areas about one company are: `companyPicker`, `tasks`, `flow` (where a lead stands and its next
step), `meetings`, `calls` (the call tool and its preparations; a meeting leads to its own by address), `markets`, `leads` (the board and the lead's page), `companies`. When two areas need each other, move the
shared part down: to the lower area, to a small one below both (as `companyPicker` and `markets` are), to `shared/` or to
`packages/domain`. Or let the page that shows both put them together.

**Where we differ from the usual advice.** Guides for feature folders (Bulletproof React) forbid any import between
features. Our screens are about records that belong together (a company page shows its leads, tasks and meetings), so an
area may use another's public surface, as long as no circle comes of it.

## 4. Reading and refreshing

| Rule | Held by |
|---|---|
| A read is a `queryOptions` factory in `api.ts`, so its key and its function stay together. | lint |
| A query key starts with the name of the table it reads. Live updates find it by that. | test: `tools/repo-rules/tests/data.test.mjs` |
| Everything the read depends on is in its key. | lint |
| A query that reads a second table is named under `ALSO_REFRESH` for that table. | review |
| Every list read has an end: `.limit()` that the screen reports, or `readAll()` with a complete order. The database cuts at 1,000 rows without saying so. | test: same file, with `FEW_ROWS` for lists that are short by nature |
| An answer goes through `unwrap()`, a change through `useAction(…, { invalidates })`. | review |
| Server data lives in the query cache, filters in the address, a draft or an open panel in component state. The same fact is not copied from one to another. | review |

## 5. Changing the database under a running app

A merge deploys migrations first and the web app after them, and a browser tab stays open for days. For a while the **old**
app talks to the **new** database.

1. **Expand:** add the new column, table or function beside the old. Merge.
2. **Move:** let the app use the new one. Merge.
3. **Contract:** in a later migration remove the old one, with a line `-- contract: <what stopped using it, and when>`.

| Rule | Held by |
|---|---|
| A migration that drops, renames, retypes or deletes says so in a `-- contract:` line. | test: `tools/repo-rules/tests/migrations.test.mjs` |
| A migration gives up instead of waiting for a lock: it starts with `set local lock_timeout = '5s';`. A migration that waits makes every request behind it wait. | test: same file |
| A constraint or `not null` on a table with rows is added `not valid`, the rows are corrected, then it is validated. | review |
| Migrations on `main` are never changed, and new ones sort after them. | CI (pull requests) |
| Every migration also runs on a real Supabase Postgres. | CI |

## 6. Recording a decision

A decision that is costly to reverse, or that goes against one of the sources below, is written where the rule is, in one
paragraph: what we do, what is usual, why we differ. Terms go to `docs/GLOSSARY.md`, business rules to
`docs/rule-inventory.md`, postponed features to `docs/COMING_SOON.md`.

## Sources

Read in full, from the projects' own repositories where the site could not be opened:

- [Bulletproof React, project structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md)
- Supabase: [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security),
  [database functions](https://supabase.com/docs/guides/database/functions),
  [securing your API](https://supabase.com/docs/guides/api/securing-your-api)
- TanStack Query: [ESLint plugin](https://tanstack.com/query/latest/docs/eslint/eslint-plugin-query)
- Squawk: [applying migrations safely](https://github.com/sbdchd/squawk/blob/master/docs/docs/safe_migrations.md)

Read as search excerpts only: TkDodo, [the query options API](https://tkdodo.eu/blog/the-query-options-api);
Martin Fowler, [parallel change](https://martinfowler.com/bliki/ParallelChange.html);
[Prisma data guide](https://www.prisma.io/dataguide/types/relational/expand-and-contract-pattern); Supabase,
[RLS performance](https://supabase.com/docs/guides/troubleshooting/rls-performance-and-best-practices-Z5Jjwv).
