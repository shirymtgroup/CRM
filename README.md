# YMT CRM

The internal CRM of YMT Group: lead research, review, outreach with legal gates, the lead flow, meetings and tasks,
in Hebrew (right to left) and English. A person decides and a person sends; the system never sends anything itself.
Each person's own Claude can work on the CRM as an **agent** that only adds and proposes.

The app is live at https://ymt-crm.ymt-web.workers.dev. **A push to `main` deploys it** after the checks pass, so work on a
branch and merge. The old app in `server/`, `client/` and `shared/` is frozen and stays until the rewrite has replaced it;
its README is `docs/OLD_APP_README.md`.

## How it is built

```
 browser: React app (apps/web)          each person's Claude
            |                                   |  MCP (packages/mcp, deployed as the Supabase function `mcp`)
            +----------------+------------------+
                             |   signed in as the person (Google), the agent marked by its token
                        S U P A B A S E   (project CRM, London, free plan)
     Postgres: access policies on every table, gate functions for every change with rules, audit triggers
```

There is no backend of ours. The browser and the MCP server call Supabase directly with the person's token; what
protects the data is the database: row-level security on every table, gate functions (`decide_lead`, `submit_lead`,
`approve_draft`, `schedule_meeting` …) for every change that has rules, and triggers for the audit log. The design is
`docs/REWRITE_PLAN.md`; the words are `docs/GLOSSARY.md`.

| Folder | What |
|---|---|
| `apps/web` | The web app: React 19, Vite, TypeScript strict, TanStack Query (`apps/web/README.md`) |
| `packages/domain` | Pure rules: score and tier, size bands, lead-flow step, normalising names and domains |
| `packages/mcp` | The MCP server's tools and prompts (`docs/AGENT_ACCESS.md`) |
| `supabase/migrations` | Schema, policies, gate functions, triggers (`2026120900NNNN_*.sql`, applied in order) |
| `supabase/tests` | Database tests on an in-process Postgres; `policies.test.mjs` is the access matrix |
| `supabase/functions` | `mcp` (the MCP server) and `rules-check` (health check) |
| `tools/import-legacy` | One-time copy of the old SQLite file into the new schema |
| `tools/score-parity` | Replays the old score beside the new one on every lead |
| `tools/repo-rules` | Tests of the repository itself: architecture, migrations, workflows, documents |
| `docs` | Plan, glossary, rule inventory, operations, coming soon, and the standards below |
| `.claude/rules` | The standards in short, per kind of file, for Claude Code |

**Standards.** `docs/ARCHITECTURE.md` (where code belongs), `docs/CODING_STANDARDS.md` (how it is written) and
`docs/DESIGN_PRACTICES.md` (modules and screens). Each rule names the check that holds it.

## Run it

Requirements: Node.js 22.13 or newer, npm. No Docker is needed for development or tests.

```
npm install
cp apps/web/.env.example apps/web/.env.local     # fill in the publishable key, as the file says
npm run dev -w apps/web                          # http://localhost:5173 (fixed port: Google returns there)
```

Sign in with a Google account whose e-mail is on the allow-list (`docs/OPERATIONS.md` section 1). The app works on
the one Supabase project, so what you change is real data.

## Test it

| Command | What it checks |
|---|---|
| `npm run verify` | Every row below down to the tools, at once, without the browser tests |
| `npm test -w tools/repo-rules` | Import circles, area boundaries, query keys, unbounded reads, migrations, workflows, document links |
| `npm run lint`, `npm run typecheck` | Lint of the packages, tools and database tests; types of the tools |
| `npm test -w supabase` | Schema, the access matrix for every table and caller, every gate and agent limit (in-process Postgres) |
| `npm test -w packages/domain` | The pure rules |
| `npm test -w packages/mcp` | The MCP tools |
| `npm test -w apps/web` | Components, stories, the data layer |
| `npm run test:e2e -w apps/web` | The built app in a browser against a fake backend: flows, accessibility, both languages and themes |
| `npm run typecheck -w apps/web`, `npm run lint -w apps/web` | Types against the generated database types; lint and import directions |
| `npm test -w tools/import-legacy` | The copy from the old SQLite file |
| `npm run dry-run -w tools/import-legacy -- ../../data/ymt.db` | Rehearses the import of the real data through every migration |
| `npm test -w tools/score-parity` | Old and new score agree at every level |
| `npm test` | The old app's tests (four fail on Windows with a temp-folder permission error, unrelated) |

## Deploy it

A push to `main` does all of this by itself (`docs/OPERATIONS.md`, section 10): checks, a backup, pending migrations, the
`mcp` function, the web app. By hand, step by step in `docs/OPERATIONS.md`:

- **Database:** rehearse with the tests above, back up, then `npx supabase db push --remote`; regenerate the types
  (`npx supabase gen types typescript --linked > apps/web/src/shared/supabase/database.types.ts`).
- **Functions:** `npx supabase functions deploy mcp --no-verify-jwt --project-ref znjrfzrymnwkeeffapvz`.
- **Web app:** `npm run build -w apps/web`, then `npx wrangler deploy` from `apps/web`.

Accounts: everything is under the `shirymtgroup` GitHub account and reached from the command line only (`CLAUDE.md`).
Secrets (database password, Google client secret) are typed by a person, never written into tracked files.

## Install the team's Claude plugin

The `ymt-crm` plugin (`plugins/ymt-crm`) brings the CRM connector and the team's skills into Claude.

- **Claude Code:** `/plugin install ymt-crm --marketplace shirymtgroup/CRM`
- **Claude apps (claude.ai, desktop, Cowork):** on the plugins page add the marketplace `shirymtgroup/CRM`, then add
  `ymt-crm`.

## Where to read next

- `docs/REWRITE_PLAN.md` – goals, architecture, the steps and their status
- `docs/OPERATIONS.md` – people on the allow-list, migrations, deployment, backups, sign-in problems
- `docs/AGENT_ACCESS.md` – connecting Claude, the tools, what an agent may and may not do
- `docs/rule-inventory.md` – every rule of the old app and where it lives now; the open list at the top
- `docs/GLOSSARY.md` – the vocabulary
- `docs/COMING_SOON.md` – features left out of the first version
- `docs/SCHEMA_SIMPLIFICATION.md` – how 29 tables became 20
