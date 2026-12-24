# @ymt/web

The YMT CRM web app: React 19, Vite, TypeScript (strict), Tailwind 4. It talks to Supabase directly; there is no
backend of ours. The plan is `docs/REWRITE_PLAN.md`; the vocabulary is `docs/GLOSSARY.md`.

## Run it

```
cp apps/web/.env.example apps/web/.env.local     # then fill in the publishable key (see the comment in the file)
npm run dev -w apps/web                          # http://localhost:5173 – the port is fixed
```

The port never moves (`strictPort`): Google sign-in returns only to `http://localhost:5173`.

| Command | What it does |
|---|---|
| `npm run dev -w apps/web` | Development server on port 5173 |
| `npm run typecheck -w apps/web` | `tsc --noEmit`, strict |
| `npm run lint -w apps/web` | ESLint: TypeScript with types, React hooks, queries, accessibility, import directions, logical classes and colour tokens |
| `npm test -w apps/web` | Vitest with coverage (`src/shared/**` must stay at 75% of lines or more) |
| `npm run build -w apps/web` | Production build into `dist/` |
| `npm run storybook -w apps/web` | Storybook on port 6006 |
| `npm run build-storybook -w apps/web` | Static Storybook into `storybook-static/` |
| `npm run test:e2e -w apps/web` | Builds the app for the browser tests and runs them (flows and accessibility), see "Browser tests" |
| `npm run e2e:visual -w apps/web` | Compares the screens with the reference images (Windows only, not in CI) |
| `npm run bundle-report -w apps/web` | Sizes of the files in `dist/` (raw and gzip) and of the first load; run after `build` |

Regenerate the database types after every migration:
`npx supabase gen types typescript --linked > apps/web/src/shared/supabase/database.types.ts`.

## Layout

```
src/main.tsx
src/app/               shell: providers, routes, AppShell, navigation, command palette, shortcuts
src/features/<area>/   api.ts (every read and write of the area), pages/, components/, hooks/
src/shared/ui/         design-system primitives, each with stories and tests
src/shared/supabase/   client, generated types, result helpers, query cache defaults, live updates
src/shared/i18n/       language provider, strings (he, en), format helpers
src/shared/lib/        small helpers without UI (useAction, storage, ilike)
src/test/              test setup, fake Supabase client, providers for tests and Storybook
```

Import directions, enforced by ESLint:

- `shared/` imports nothing from `features/` or `app/`.
- `features/` imports nothing from `app/`.
- Screens (`pages/`, `components/`, `hooks/`, and `app/`) never import the Supabase client; they go through an `api.ts`.
- Of another area, only its `index.ts`, `components/` and `hooks/`.

The whole set of rules, with reasons, is `docs/ARCHITECTURE.md`; `npm test -w tools/repo-rules` checks what ESLint cannot see.

Imports use the `@/` alias for `src/` and carry the file extension.

## Routes

A signed-out visitor sees the sign-in page at every address. Signed in:

| Path | Screen |
|---|---|
| `/` | redirects to `/today` |
| `/today` | Today: what needs the person, overdue first, each with its next step |
| `/review` | Review: leads to decide on (`?view=verify`, `deferred`, `rejected`) |
| `/flow` | Lead flow: table or board (`?view=board`), filters in the address, quick view, step, close and reopen |
| `/outreach` | Outreach: `?view=approve`, `send`, `followups`, `sent`, `rejected`; `?draft=<id>` opens a draft |
| `/meetings` | Meetings (`?view=summarize`, `week` or `past`, `?week=<day>`, `?who=all`, `?q=`, `?meeting=<id>` opens the panel) |
| `/calls`, `/calls/:id` | Call preparation: the list (`?new=1` starts one) and one call in the call tool; `/calls/meeting/:id` goes to the one of a meeting |
| `/tasks` | Tasks: `?view=all`, `client` (what clients owe us) or `done`; `?who=<person>`, `?q=` |
| `/companies` | Companies: list with search, filters, sorting, CSV export and the new-company dialog |
| `/search`, `/search/new` | Search templates and a new one |
| `/lists` | Lists: `?tab=watch`, `excluded`, `shepha`, `contact` (do not contact) |
| `/reports` | Reports: the pipeline, `?tab=research` and `?tab=outreach` |
| `/settings/:section` | Settings: `general` (language, theme), `outreach`, `people` (the allow-list, read-only), `agent`, `audit` (the audit log with filters); `/settings` opens General |
| `/oauth/consent` | An agent's sign-in: approve or deny (outside the frame) |
| anything else | "This page does not exist", inside the frame, with the way to Today |

Record pages, each marked in the sidebar under its parent (`DETAIL_ROUTES`): `/leads/:id` (Lead flow),
`/companies/:id` (Companies), `/search/:id`, `/lists/watch/:id`.

A screen that throws while drawing, or whose code cannot be downloaded (offline, or a new version was deployed
meanwhile), shows a message with a reload button inside the frame (`src/app/ErrorBoundary.tsx`); moving to another
address clears it.

The old app's addresses redirect, carrying the record id where there is one. The table is `RENAMED_PATHS` in
`src/app/navigation.ts`: for example `/approvals` → `/outreach?view=approve`, `/research/cards/:id` → `/leads/:id`,
`/clients` → `/companies`. `/deals` and `/deals/*` (the deal page of the first rewrite) go to `/flow`: a deal is now
part of its lead, whose id is not the deal's.

`src/app/navigation.ts` is the single map behind the sidebar, the phone's tab bar, the command palette, the `g x`
shortcuts and the routes. The design behind it is `design/DESIGN.md`.

### The frame

`AppFrame.tsx` is the frame without sign-in or database: sidebar (labels from 1181px, icons from 768px), one content
sheet with a header bar, and on a phone a bottom tab bar with a "More" sheet. `AppShell.tsx` wires it to the
signed-in person and to live updates. A page fills the header bar with `<PageHeader title actions breadcrumb />`
and is centred and padded unless its root is `<PageBody layout="flush">` (lists, queues, records) or
`layout="wide"`. Storybook shows the frame with four demo screens under **App / Frame**.

## Data conventions

- **Reading goes through TanStack Query.** Defaults (`shared/supabase/queryClient.ts`): fresh for 30 seconds, kept
  for 5 minutes, one retry, refetch when the window gets focus.
- **Every query key starts with the name of the table it reads**, e.g. `['companies', 'list', filters]`,
  `['leads', 'detail', id]`, `['profiles', 'me', userId]`. A query over several tables starts with the main one.
- **Live updates.** `useRealtimeInvalidation()` is mounted once in the shell. It listens to changes in the public
  schema and refreshes every query whose key starts with the changed table's name, plus the keys `ALSO_REFRESH`
  names for tables read inside another table's query (a draft, meeting, contact, task or exclusion changes the lead
  flow; a contact, exclusion or lead changes the company pages).
- **`unwrap()` / `unwrapCount()`** (`shared/supabase/result.ts`) turn Supabase's `{ data, error }` into
  data-or-throw with a readable message, so queries and actions see ordinary errors.
- **Changes go through `useAction(fn, { invalidates })`** (`shared/lib/useAction.ts`), a thin layer over
  `useMutation` that returns `{ run, busy, error, clearError }` and refreshes the named query keys after success.
- **`<Loaded query={...}>{(data) => ...}</Loaded>`** shows a skeleton, an error with a retry, or the data.
- The cache lives in memory only and is emptied on sign-out.

### Live updates need the tables in the publication

Supabase delivers changes only for tables in the `supabase_realtime` publication; for any other table
`useRealtimeInvalidation()` receives nothing and screens refresh only on window focus and after 30 seconds.
`supabase/migrations/20261209000004_live_updates.sql` adds the first tables and
`20261209000008_simplify.sql` adds `leads` and `exclusions` (the tables it drops leave the publication with them).
Live now: `companies`, `contacts`, `leads`, `drafts`, `tasks`, `activities`, `meetings`, `search_sessions`,
`search_templates`, `exclusions`, `watch_lists`, `watch_list_entries`, `call_preps`. The migrations must be pushed
(`npx supabase db push --remote`) for live updates to work.

A screen that shows another table live needs that table added by a later migration. Candidates not in the list:
`evidence_facts`, `search_template_versions`, `offerings`, `settings`.
Row-level security applies to live updates as well: a signed-out or unlisted client receives nothing.

### Lists longer than 1,000 rows

The database answers with at most 1,000 rows. A list that may be longer is read with `readAll()`
(`shared/supabase/readAll.ts`); every other list carries an explicit `.limit()` and says on screen when it was reached.

## Security headers

`public/_headers` is read by Cloudflare's static hosting. Besides the usual headers it sets a
Content-Security-Policy that allows only the app itself and the Supabase project (`https://` and `wss://` on
`znjrfzrymnwkeeffapvz.supabase.co`): scripts, styles and fonts from the app only (the theme script is a file, not
inline), images from the app and `data:`, no frames but its own (the call tool, whose page has a policy of its own: closed off, nothing sent out), no plugins, forms only to the app, and the app may not be
framed. Google sign-in needs nothing more: it is a top-level navigation to Supabase and Google and back. The browser
tests serve the build with these headers (the Supabase origin swapped for the fake one) and fail on any violation.

## Browser tests

`e2e/` holds Playwright tests (Chromium only) of the built app. They never reach Supabase: the app is built in mode
`e2e` (`npm run build:e2e`, into `dist-e2e/`), which reads only `e2e/.env.e2e` (a fake host,
`https://ymt-e2e.supabase.test`, and a placeholder key; `.env.local` is not read). `e2e/serve.ts` serves the build
with the headers of `public/_headers`. In the browser every request to the fake host is answered by an in-memory
backend (`e2e/fake/`): sign-in and the session (stored the way supabase-js stores it, so the app opens signed in),
PostgREST reads and writes with filters, embeds, counts and ordering (`postgrest.ts`), the database functions the
app calls with the rules it relies on (`rpc.ts`), and the realtime socket. The data is `e2e/fake/seed.ts`; the clock
is fixed at 14 December 2026, 11:00 in Jerusalem. A request the fake does not know fails the test, and so does any
console error or warning and any CSP violation (`e2e/fixtures.ts`).

```
npm run test:e2e -w apps/web       # build for e2e, then the flows and the accessibility checks
npm run e2e -w apps/web            # the same without building again
npm run e2e -w apps/web -- review  # one spec file
```

Playwright uses its own Chromium. Set `E2E_CHROMIUM` to the path of another one where it cannot be downloaded.

- **Flows** (`e2e/specs/*.spec.ts`): sign-in, Review, Lead flow, company page, search templates, lists, outreach,
  meetings, tasks, reports, settings, the consent page, Hebrew, the keyboard, addresses and the CSP.
- **Accessibility** (`a11y.spec.ts`): axe-core with the WCAG 2.1 A and AA rules on every main screen, in light and
  dark, English and Hebrew, plus the sign-in page, the consent page, a dialog and the command palette.
- **Visual reference images** (`visual.spec.ts`, project `visual`): the main screens in light and dark, English and
  Hebrew at 1440×900, and three at a phone's width, with reduced motion. The images in `e2e/visual/` were made on
  Windows and are named for it (`-win32.png`); fonts render differently on Linux, so CI does not compare them. After a
  deliberate change of the look, run `npm run e2e:visual:update -w apps/web` and check the changed images in the diff.

CI runs the flows and the accessibility checks (job `e2e` in `.github/workflows/ci.yml`), not the visual comparison.

## Sign-in

Google only, through Supabase Auth. After sign-in the app loads the person's row from `profiles` (its `id` is the
Auth user id). A refused sign-in comes back with `error_description` in the address and is shown on the sign-in
page. An account without a profile row is kept on the sign-in page.

## Languages

Hebrew (default, right to left) and English. `strings/en.ts` defines the keys; `strings/he.ts` is typed against it,
so a missing or an extra key does not compile, and a test checks that the placeholders match. `t()` throws on a
missing placeholder value. The choice is stored in `localStorage['ymt.language']`.

## Web addresses

An address a person types (a company's website, a LinkedIn profile) is saved and opened through `webAddress()` of
`@ymt/domain`: `example.com` becomes `https://example.com`, and anything that is not an http(s) address is refused. Without
it a bare host opens as a page of the CRM.

## On a phone

`public/manifest.webmanifest` makes the app installable (home-screen icon, own window, shortcuts to Today, Review and
Tasks). There is no service worker: the app needs a connection. The `theme-color` of `index.html` follows the theme.

## Design system

`shared/ui` implements `design/DESIGN.md`: tokens in `tokens.css`, the Tailwind scale in `src/index.css`
(14px base; `text-sm` is 13px; radii `control`, `tile`, `card`, `panel`; breakpoints `md` 768, `rail` 960,
`wide` 1181). Light and dark follow `html[data-theme]`, set before first paint by `public/theme-init.js`.
Every primitive has a story file; `stories.test.tsx` renders every story in both languages as part of
`npm test`. The Storybook toolbar switches language (and direction) and theme.

Beyond the basics (Button, Badge, Card, Dialog, Tabs, Toast, EntityForm …) there are three families:
page (`PageHeader`, `PageBody`, `RecordLayout`, `Section`), lists and queues (`DataTable`, `FilterBar`,
`SearchField`, `FilterChip`, `Menu`, `SegmentedControl`, `SplitView`, `QueueList`, `QueueItem`, `DecisionBar`,
`SidePanel`, `Board`) and records (`StepTracker`, `NextStep`, `Timeline`, `Composer`, `InlineEdit`, `PropertyList`,
`BarList`, `ColumnChart`, `StatTile`, `Avatar`, `ScoreRing`, `TierBadge`, `EvidenceList`, `Quote`, `AgentMark`, `CheckList`, form fields).

Status colours live in `STATUS_TONES` (`Badge.tsx`), keyed by the new vocabulary: `draft`, `meeting`, `lead`,
`contact`, `searchSession`, `verdict`, `tier`, `searchTemplate`, `evidenceCheck`. Each map is checked by the compiler against the
value lists in `@ymt/domain`.

## Known gaps and notes for the next steps

- **Stories run in jsdom**, not in a real browser, and without the accessibility check. The plan's Storybook
  Vitest addon (browser mode, axe) is a later step.
