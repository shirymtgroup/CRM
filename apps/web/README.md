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
| `/today` | Today | minimal: the person's name and row counts read from Supabase |
| `/drafts` | Drafts | placeholder |
| `/calendar` | Calendar | placeholder |
| `/flow` | Lead flow | placeholder |
| `/research` | Research review | placeholder |
| `/conversations` | Conversations | placeholder |
| `/research/templates` | Search templates | placeholder |
| `/research/watch-lists` | Watch lists | placeholder |
| `/research/excluded` | Excluded companies | placeholder |
| `/reports/outreach` | Outreach report | placeholder |
| `/research/metrics` | Research metrics | placeholder |
| `/clients` | Clients | placeholder |
| `/settings` | Settings | placeholder |
| anything else | redirects to `/today` | |

The paths are the old app's, except three that follow the renames of plan section 5. The old addresses redirect:

| Old path | New path |
|---|---|
| `/approvals` | `/drafts` |
| `/research/mandates` | `/research/templates` |
| `/research/blocked` | `/research/excluded` |

The navigation is the old app's Focused view; there is no view switch. `src/app/navigation.ts` is the single map
behind the sidebar, the phone's tab bar, the command palette, the `g x` shortcuts and the routes.

Detail routes that return with their screens, keeping the old paths: `/research/cards/:id`,
`/research/templates/:id`, `/research/watch-lists/:id`, `/conversations/:contactId`, `/deals/:id`, `/clients/new`,
`/companies/:id`, `/meetings/:id/complete`.

## Data conventions

- **Reading goes through TanStack Query.** Defaults (`shared/supabase/queryClient.ts`): fresh for 30 seconds, kept
  for 5 minutes, one retry, refetch when the window gets focus.
- **Every query key starts with the name of the table it reads**, e.g. `['companies', 'list', filters]`,
  `['deals', 'detail', id]`, `['profiles', 'me', userId]`. A query over several tables starts with the main one.
- **Live updates.** `useRealtimeInvalidation()` is mounted once in the shell. It listens to changes in the public
  schema and refreshes every query whose key starts with the changed table's name.
- **`unwrap()` / `unwrapCount()`** (`shared/supabase/result.ts`) turn Supabase's `{ data, error }` into
  data-or-throw with a readable message, so queries and actions see ordinary errors.
- **Changes go through `useAction(fn, { invalidates })`** (`shared/lib/useAction.ts`), a thin layer over
  `useMutation` that returns `{ run, busy, error, clearError }` and refreshes the named query keys after success.
- **`<Loaded query={...}>{(data) => ...}</Loaded>`** shows a skeleton, an error with a retry, or the data.
- The cache lives in memory only and is emptied on sign-out.

### Live updates need the tables in the publication

Supabase delivers changes only for tables in the `supabase_realtime` publication; for any other table
`useRealtimeInvalidation()` receives nothing and screens refresh only on window focus and after 30 seconds.
`supabase/migrations/20261209000004_live_updates.sql` adds 17 tables: `companies`, `contacts`, `deals`, `drafts`,
`lead_cards`, `tasks`, `activities`, `meetings`, `suggested_contacts`, `search_sessions`, `search_templates`,
`excluded_companies`, `do_not_contact_entries`, `watch_lists`, `watch_list_entries`, `company_markets`,
`skipped_companies`. It must be pushed (`npx supabase db push --remote`) for live updates to work.

A screen that shows another table live needs that table added by a later migration. Candidates not in the list:
`evidence_facts`, `search_template_versions`, `shepha_exclusions`, `offerings`, `workflows`, `settings`.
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

`shared/ui` is the old app's design system in TypeScript: same tokens (`tokens.css`), same classes, same
behaviour. Light and dark follow `html[data-theme]`, set before first paint by `public/theme-init.js`.
Every primitive has a story file; `stories.test.tsx` renders every story in both languages as part of
`npm test`. The Storybook toolbar switches language (and direction) and theme.

Status colours live in `STATUS_TONES` (`Badge.tsx`), keyed by the new vocabulary: `draft`, `deal`, `meeting`,
`leadCard`, `searchSession`, `verdict`, `tier`, `searchTemplate`. Each map is checked by the compiler against the
value lists in `@ymt/domain`.

## Known gaps and notes for the next steps

- **Timeline channel icons.** The old `Timeline` had no icon for the `whatsapp` channel and would crash on a
  WhatsApp activity. When Timeline is built, type its icon map as `Record<ActivityChannel, LucideIcon>` over
  `ACTIVITY_CHANNELS` from `@ymt/domain`, so a channel without an icon does not compile.
- **Navigation badges** show nothing yet: `useNavCounts()` returns zeros until the features supply their counts.
- **Command palette** jumps to screens and switches theme and language. Searching companies, contacts and deals
  comes with those screens.
- **Not ported yet** (they arrive with the screens that use them): `FilePicker`, `GeneratedText`, the install
  button and the PWA plugin.
- **Stories run in jsdom**, not in a real browser, and without the accessibility check. The plan's Storybook
  Vitest addon (browser mode, axe) is a later step.
