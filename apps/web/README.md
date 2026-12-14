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
| `npm run lint -w apps/web` | ESLint: TypeScript, React hooks, accessibility, import directions |
| `npm test -w apps/web` | Vitest with coverage (`src/shared/**` must stay at 75% of lines or more) |
| `npm run build -w apps/web` | Production build into `dist/` |
| `npm run storybook -w apps/web` | Storybook on port 6006 |
| `npm run build-storybook -w apps/web` | Static Storybook into `storybook-static/` |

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
src/shared/lib/        small helpers without UI (useAction)
src/test/              test setup, fake Supabase client, providers for tests and Storybook
```

Import directions, enforced by ESLint:

- `shared/` imports nothing from `features/` or `app/`.
- `features/` imports nothing from `app/`.
- Screens (`pages/`, `components/`, `hooks/`, and `app/`) never import the Supabase client; they go through an `api.ts`.

Imports use the `@/` alias for `src/` and carry the file extension.

## Routes

A signed-out visitor sees the sign-in page at every address. Signed in:

| Path | Screen | State |
|---|---|---|
| `/` | redirects to `/today` | |
| `/today` | Today | what needs the person today: their leads, tasks and drafts, tiles and their lead flow |
| `/review` | Review (leads to decide on) | placeholder |
| `/flow` | Lead flow | board and table of the leads by step, quick view, close and reopen |
| `/outreach` | Outreach (`?tab=approve` drafts, `?tab=waiting` conversations) | placeholder |
| `/meetings` | Meetings (`?view=summarize` or `?view=past`, `?who=all`, `?q=`, `?meeting=<id>` opens the panel) | upcoming, to summarise and past meetings by day, mine or all, the meeting panel with the summary form, scheduling |
| `/companies` | Companies | list with search, filters, sorting, CSV export and the new-company dialog |
| `/search` | Search templates | placeholder |
| `/lists` | Lists (`?tab=watch`, `?tab=excluded`) | placeholder |
| `/reports` | Reports (`?tab=outreach`, `?tab=research`) | placeholder |
| `/settings` | Settings | placeholder |
| anything else | redirects to `/today` | |

Record pages, each marked in the sidebar under its parent: `/leads/:id` (Lead flow), `/companies/:id`
(Companies), `/search/:id`, `/lists/watch/:id`, `/settings/:section`. They are placeholders in `App.tsx`
(`DETAIL_ROUTES`) until their feature pages replace them. Built so far: `/companies/:id` (the company with its
people – confirmed ones, and the suggested ones to confirm or dismiss – details, Asian markets, leads, tasks and
timeline) and `/leads/:id` (a lead from find to close: for an accepted lead the tracker over the three stages
approach, meeting and quote, close as won or lost and reopen through `close_lead` / `reopen_lead`, model and money,
timeline, tasks, people; a lead still in review shows its status and points to Review).

The old app's addresses redirect, carrying the record id where there is one. The table is `RENAMED_PATHS` in
`src/app/navigation.ts`: for example `/approvals` → `/outreach?tab=approve`, `/research/cards/:id` → `/leads/:id`,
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
`search_templates`, `exclusions`, `watch_lists`, `watch_list_entries`. The migrations must be pushed
(`npx supabase db push --remote`) for live updates to work.

A screen that shows another table live needs that table added by a later migration. Candidates not in the list:
`evidence_facts`, `search_template_versions`, `offerings`, `settings`.
Row-level security applies to live updates as well: a signed-out or unlisted client receives nothing.

## Sign-in

Google only, through Supabase Auth. After sign-in the app loads the person's row from `profiles` (its `id` is the
Auth user id). A refused sign-in comes back with `error_description` in the address and is shown on the sign-in
page. An account without a profile row is kept on the sign-in page.

## Languages

Hebrew (default, right to left) and English. `strings/en.ts` defines the keys; `strings/he.ts` is typed against it,
so a missing or an extra key does not compile, and a test checks that the placeholders match. `t()` throws on a
missing placeholder value. The choice is stored in `localStorage['ymt.language']`.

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
`Avatar`, `ScoreRing`, `TierBadge`, `EvidenceList`, `Quote`, `AgentMark`, `CheckList`, form fields).

Status colours live in `STATUS_TONES` (`Badge.tsx`), keyed by the new vocabulary: `draft`, `meeting`, `lead`,
`contact`, `searchSession`, `verdict`, `tier`, `searchTemplate`, `evidenceCheck`. Each map is checked by the compiler against the
value lists in `@ymt/domain`.

## Known gaps and notes for the next steps

- **Navigation badges** show nothing yet: `useNavCounts()` returns zeros until the features supply their counts.
- **Command palette** jumps to screens and switches theme and language. Searching companies, contacts and leads
  comes with those screens.
- **Not ported yet** (they arrive with the screens that use them): `FilePicker`, `GeneratedText`, the install
  button and the PWA plugin.
- **Stories run in jsdom**, not in a real browser, and without the accessibility check. The plan's Storybook
  Vitest addon (browser mode, axe) is a later step.
