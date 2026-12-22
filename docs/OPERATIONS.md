# Operations

How to run the YMT CRM day to day: people, migrations, deployment, backups and what to do when something breaks.
Accounts and tools are listed in `CLAUDE.md` (GitHub `shirymtgroup`, Supabase project `CRM`, ref
`znjrfzrymnwkeeffapvz`, London, free plan). Every command runs from the repository root, `C:\code\ymt`.

There is **one** Supabase project for development and real use. Anything that writes to it changes the real data.

## Contents

1. People: add to the allow-list, remove, what removal cuts off
2. Migrations: write, rehearse, apply
3. Database types
4. Deploy the functions
5. Deploy the web app
6. Backups and restore
7. When sign-in breaks
8. Health checks

---

## 1. People

Who may sign in is the table `public.profiles` (the allow-list). Sign-in is Google only. When someone signs in for the
first time, the trigger `private.handle_new_user` (migration 2) looks for their e-mail in `profiles`; if it is there the
profile takes the new account's id, otherwise the sign-in is refused and no account is created. Every listed person
has full access (roles are postponed, `docs/COMING_SOON.md`).

### Add a person

Supabase dashboard → SQL Editor, or from a listed person's own session:

```sql
insert into public.profiles (email, display_name) values (lower('dana@ymtgroup.com'), 'Dana Cohen');
```

The e-mail must be the Google account they sign in with, in lower case. They can sign in at once. The change is in the
audit log.

### Remove a person

```sql
-- 1. What they own: active templates block the removal (an active template must have an owner, R-TPL-10).
select id, code, name, status from public.search_templates where owner_id = (select id from public.profiles where email = 'dana@ymtgroup.com');
-- Pause them or give them another owner first:
update public.search_templates set owner_id = (select id from public.profiles where email = 'shir@ymtgroup.com')
 where owner_id = (select id from public.profiles where email = 'dana@ymtgroup.com');
-- 2. Their tasks must go to someone (a task needs a listed assignee; the delete is refused while they have tasks):
update public.tasks set assignee_id = (select id from public.profiles where email = 'shir@ymtgroup.com')
 where assignee_id = (select id from public.profiles where email = 'dana@ymtgroup.com');
-- 3. Remove them from the allow-list:
delete from public.profiles where email = 'dana@ymtgroup.com';
-- 4. Their sign-in account: Dashboard → Authentication → Users → the user → Delete user.
```

What removal cuts off, and when:

- **At once, on the next request:** every policy and every gate asks `private.is_member()`, which looks the caller up
  in `profiles`. A removed person still holding a valid token reads no rows and writes nothing; every gate refuses
  them. The same holds for **their agent**, whose token is theirs (the MCP server calls the database as the person).
- **What stays:** rows they wrote. Where they were named, the reference is kept as empty: lead owner, decided by, the
  author of a draft review, the organiser of a meeting, the audit log's actor (`on delete set null`). A draft's
  `created_by` has no such rule, so a person who wrote drafts cannot be deleted; leave them in `profiles` with a
  display name like "Dana (left)" and delete only their Auth user (step 4), which is enough to keep them out.
- **Their Auth user (step 4)** ends their sessions and refresh tokens and the agent's OAuth grant. Without step 4 they
  can still sign in to Supabase Auth but see nothing, and a new sign-in is refused at the allow-list.

Check: as them (or with their token) any request to `/rest/v1/companies` returns `[]`; the MCP function answers 401
or "Only a listed person".

## 2. Migrations

Files: `supabase/migrations/2026120900NNNN_<name>.sql`, applied in name order. A migration is never edited after it
was pushed; a change is a new file.

1. **Write** the migration and its tests (`supabase/tests/*.test.mjs`). If it adds a table, add it to the matrix in
   `supabase/tests/policies.test.mjs`; if it adds a SECURITY DEFINER function, add it with its reason to
   `DEFINER_FUNCTIONS` there (the test fails until you do). Revoke `execute` from `public, anon` on every new function
   and grant it to `authenticated` (Supabase grants new functions to `anon` by default).
2. **Rehearse** on an in-process Postgres (no Docker): `npm test -w supabase`. Also run
   `npm test -w tools/import-legacy`, `npm run dry-run -w tools/import-legacy -- ../../data/ymt.db` (the real data
   through every migration), `npm test -w tools/score-parity` and `npm run typecheck -w apps/web`.
3. **Check the real data** against any new constraint, read-only:
   `npx supabase db query --remote --read-only "select count(*) from public.<table> where not (<the check>)"`.
4. **Back up** (section 6).
5. **Apply:** `npx supabase db push --remote`. It lists the files it will apply and asks to confirm.
6. **Advisors:** `npx supabase db advisors --remote --type security` and `--type performance` (add `--level info`
   for the index findings). Expected and accepted: "Signed-In Users Can Execute SECURITY DEFINER Function" for each gate
   on the list in `policies.test.mjs`, and "Leaked password protection" (no passwords are used; Google only).
7. **Regenerate the types** (section 3) and commit them with the migration.

If a push fails halfway, the failing migration is rolled back as a whole (each file runs in one transaction); fix it
in a new file only if an earlier one already went through.

## 3. Database types

After every applied migration:

```
npx supabase gen types typescript --linked > apps/web/src/shared/supabase/database.types.ts
npm run typecheck -w apps/web
```

A schema change that breaks a screen then fails the type check. The CI job `migrations` generates the types from the
migrations and fails with the difference when the file in the repository is not the same.

## 4. Deploy the functions

Two Supabase functions (`supabase/functions`):

| Function | What it is | Deploy |
|---|---|---|
| `mcp` | The MCP server for agents (logic in `packages/mcp`). Public address `https://znjrfzrymnwkeeffapvz.supabase.co/functions/v1/mcp` | `npx supabase functions deploy mcp --no-verify-jwt --project-ref znjrfzrymnwkeeffapvz` |
| `rules-check` | Health check: the shared rules run inside a function | `npx supabase functions deploy rules-check --project-ref znjrfzrymnwkeeffapvz` |

`mcp` checks the caller's token itself, which is why it is deployed with `--no-verify-jwt`; it needs no secret (it reads
`SUPABASE_URL` and the publishable key Supabase gives every function). After a deploy:

```
curl https://znjrfzrymnwkeeffapvz.supabase.co/functions/v1/mcp/oauth-protected-resource     # metadata
curl -i -X POST https://znjrfzrymnwkeeffapvz.supabase.co/functions/v1/mcp                    # 401 without a token
```

`npx supabase functions list` shows what is deployed.

### Agent sign-in: Claude is registered by hand

> **Current state (15 Dec 2026): only the "Claude" client is registered.** The "Claude Code" client was removed, because a
> connector added in a Claude app is available in Claude Code too. The Claude Code lines in this section describe how to
> add a separate client again if the command-line tool ever needs its own sign-in; the web app no longer shows or reads
> a client ID for it.

Dynamic client registration stays **off**: with it on, anyone could register a look-alike program (named "Claude",
with a convincing logo) and phish a team member into approving it, which would give it that person's access. Once, in
the Supabase dashboard:

1. **Authentication › OAuth Server**: on; *Authorization path* `/oauth/consent`; *Allow dynamic client registration*
   off (matches `auth.oauth_server` in `supabase/config.jsonc`).
2. **Authentication › OAuth Apps › Add a new client**, twice, both of type **Public** (no secret, PKCE):
   `Claude` with redirect URI `https://claude.ai/api/mcp/auth_callback` (claude.ai, desktop, mobile), and
   `Claude Code` with redirect URI `http://localhost:8976/callback`.
3. Put the client IDs (public, not secrets) in `apps/web/.env.local`: `VITE_AGENT_CLIENT_ID` (the "Claude" client).
   Build and deploy the web app (section 5).

Each person then copies the address and the client ID from Settings › My agent: in a Claude app, *Add custom
connector*, OAuth sign-in, *Use your own OAuth client*, paste the client ID, leave the secret empty, *Connect*, approve
on the CRM page (settings cannot be changed afterwards: remove the connector and add it again); in Claude Code, the
`claude mcp add --transport http --client-id <id> --callback-port 8976 ymt-crm <address>` command the page shows, then
`/mcp`. Details and the manual test are in `docs/AGENT_ACCESS.md`.

Known limits: Supabase matches redirect URIs exactly, so Claude Code must be added with `--callback-port 8976`. If a
Claude app is refused with a redirect mismatch, the error shows the address it used; add it to the "Claude" client's
redirect URIs.

## 5. Deploy the web app

Deployed on Cloudflare (static files only) at https://ymt-crm.ymt-web.workers.dev, worker name `ymt-crm`. To deploy again: `npm run build -w apps/web`, then `npx wrangler deploy` from `apps/web`.

```
npm run build -w apps/web            # apps/web/dist
npx wrangler login                   # once, with the shirymtgroup GitHub account
npx wrangler pages deploy apps/web/dist --project-name ymt-crm
```

The build needs `apps/web/.env.local` (or the same variables in Cloudflare): the project address and the
**publishable** key, never the secret key, and the agent's OAuth client ID (`VITE_AGENT_CLIENT_ID`,
section 4); without it Settings › My agent says the agent is not set up yet. After the first deploy:

1. Supabase → Authentication → URL configuration: add the Cloudflare address to *Site URL* / *Redirect URLs*.
2. Google Cloud Console → the OAuth client: nothing to add (Google redirects to Supabase, not to the app), but keep
   the consent screen published.
3. Sign in on the new address; check the deployment checklist in plan section 11.

## 6. Backups and restore

**What the free plan gives:** nothing automatic. Supabase's documentation (checked 2026-12-14,
supabase.com/docs/guides/platform/backups) says daily backups are made for Pro, Team and Enterprise projects (7, 14 and up
to 30 days kept), point-in-time recovery is a paid add-on, and it recommends that free projects export their data
regularly with the CLI and keep the copies elsewhere. A free project is also paused after a week without activity; it
is woken from the dashboard and loses nothing.

So **the backup is ours**: weekly, and before every migration. `tools/backup` (plan section 4) is not built yet; until
it is, use these commands. They need either Docker Desktop (the CLI runs `pg_dump` in a container) or the PostgreSQL 17
client tools (`pg_dump`, `psql`; the project runs Postgres 17), and the database password (Dashboard → Project
Settings → Database; reset it there if lost; type it yourself, never write it into a tracked file).

```
# With Docker (the CLI asks for the password):
npx supabase db dump --remote -f backups/2026-12-14_roles.sql --role-only
npx supabase db dump --remote -f backups/2026-12-14_schema.sql
npx supabase db dump --remote -f backups/2026-12-14_data.sql --use-copy --data-only

# Without Docker, with pg_dump 17 and the connection string from Dashboard → Connect (Session pooler if your network
# has no IPv6):
pg_dump "postgresql://postgres.znjrfzrymnwkeeffapvz:<password>@<pooler-host>:5432/postgres" --schema=public --schema=private --schema=auth --format=custom --file backups/2026-12-14.dump
```

Keep the files outside the repository folder or in `backups/` (never committed: they hold contact details). A copy on a
second disk or cloud drive is the off-site copy.

**Restore** goes into a **new** project (or the CI throwaway database), never on top of the live one:

```
psql --single-transaction --variable ON_ERROR_STOP=1 \
  --file backups/<date>_roles.sql --file backups/<date>_schema.sql \
  --command "set session_replication_role = replica" \
  --file backups/<date>_data.sql \
  --dbname "<connection string of the new project>"
```

(`session_replication_role = replica` keeps the triggers, including the audit, from firing while the rows go back.)
Then point the app's `.env.local` and the MCP connection at the new project, add the people's sign-in again (Google
provider settings, URL configuration) and check a few counts against the old project. The proof-of-concept checklist
asks for one restore tried on a throwaway database; it has not been tried yet.

**Weekly export:** the plan has none of its own beyond this backup; the CSV export of the companies list on the
Companies screen is for people, not a backup (the lead export is open in the rule inventory).

## 7. When sign-in breaks

| What you see | Likely cause | What to do |
|---|---|---|
| "This e-mail address is not on the YMT allow-list." | The Google account's e-mail is not in `profiles`, or is spelt differently | `select email from public.profiles;` and add it (section 1), in lower case |
| Google error "redirect_uri_mismatch" | The OAuth client in Google Cloud lacks `https://znjrfzrymnwkeeffapvz.supabase.co/auth/v1/callback` | Add it under *Authorized redirect URIs* |
| Back on the sign-in page after Google, with `error_description` in the address | Supabase refused it: provider switched off, wrong client secret, or the app's address not in *Redirect URLs* | Dashboard → Authentication → Providers → Google (on, client id and secret); URL configuration (`http://localhost:5173` and the deployed address) |
| Signed in, but every screen is empty | Token of a person removed from the allow-list, or the profile's id does not match the Auth user | `select p.email, p.id = u.id from public.profiles p join auth.users u on lower(u.email) = p.email;` If false, delete the Auth user and sign in again |
| "Google hasn't verified this app" or the connection drops after 7 days | The consent screen is in Testing | Publish it (External, In production; basic scopes need no review) |
| The app does not load data at all, the dashboard says *Paused* | Free project paused after a week without activity | Dashboard → Restore project |
| An agent gets 401 | Its OAuth grant expired or was revoked, or the person was removed | Reconnect in Claude (`docs/AGENT_ACCESS.md`); check the person is listed |
| Claude's sign-in fails with a redirect mismatch | The redirect URI it sent is not registered exactly | Claude Code: add it again with `--callback-port 8976`. A Claude app: add the address shown in the error to the "Claude" client's redirect URIs (Authentication › OAuth Apps) |

Logs: Dashboard → Logs → Auth (sign-in refusals show the reason), and Logs → Edge Functions for `mcp`.

## 8. Health checks

- `npm test -w supabase` – the access matrix and every gate (no Docker, no remote).
- `npx supabase db advisors --remote --type all` – see section 2 for the accepted findings.
- `npx supabase db query --remote --read-only "select version from supabase_migrations.schema_migrations order by 1"` –
  which migrations are applied.
- `curl https://znjrfzrymnwkeeffapvz.supabase.co/functions/v1/rules-check` with the publishable key as bearer – the
  shared rules answer from a function.

## 10. Automatic checks, backups and deployment (GitHub Actions)

Two workflow files: `.github/workflows/ci.yml` and `.github/workflows/backup.yml`.

**On every pull request and every push to `main`:** lint, types, the repository rules, the unit and database tests, the browser tests, and the job
`migrations`: every migration file applied in order to a real Supabase Postgres, the functions type-checked, and (with
the `SUPABASE_DB_URL` secret) a read-only comparison with what the live project has applied.

**On a push to `main` only (a merged pull request), after every check passed:**

1. an encrypted backup of the live database (`backup-before-deploy`);
2. pending migrations applied to the live database;
3. the agent server (`supabase/functions/mcp`) deployed;
4. the web app built and deployed to Cloudflare, then checked that it answers.

If the backup fails, nothing is deployed. Until all six secrets below are set, deployment is skipped with a notice.

**Every night (01:17 UTC) and on demand** (Actions > Backup > Run workflow): the same encrypted backup. Each run also
proves the backup loads: it builds an empty database from the migrations, loads the backed-up rows and compares the row
count of every table with the live project. Backups are kept 90 days as artifacts of the run.

GitHub switches scheduled workflows off after 60 days without any commit to the repository; it sends an e-mail first.
Re-enable it under Actions > Backup.

### Secrets (Settings > Secrets and variables > Actions)

| Secret | What it is | Used for |
|---|---|---|
| `SUPABASE_DB_URL` | The project's **session pooler** connection string with the database password (the direct one is IPv6 only and GitHub cannot reach it) | backups, applying migrations, the comparison |
| `BACKUP_PASSPHRASE` | A long random passphrase you make up. **Keep a copy in a password manager: without it no backup can be opened** | encrypting backups |
| `SUPABASE_ACCESS_TOKEN` | A personal access token of the Supabase account | deploying the agent server |
| `CLOUDFLARE_API_TOKEN` | A Cloudflare API token from the "Edit Cloudflare Workers" template | deploying the web app |
| `CLOUDFLARE_ACCOUNT_ID` | The Cloudflare account id | deploying the web app |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The project's publishable key (public, but kept out of the repository) | building the web app |

### Opening and restoring a backup

1. Download the artifact from the run (Actions > Backup > the run > Artifacts) and unzip it: one `.tar.gz.gpg` file.
2. Decrypt and unpack (asks for the passphrase):
   `gpg --decrypt ymt-crm-backup-<date>.tar.gz.gpg | tar -xzf -`
   This gives a folder `backup/` with `roles.sql`, `schema.sql`, `data.sql` (everything, including sign-in accounts),
   `public_data.sql` (the CRM's tables alone), `row_counts.tsv` and `manifest.txt`.
3. Into a **new** Supabase project (never over the live one without a fresh backup first):
   `psql --single-transaction -v ON_ERROR_STOP=1 -f backup/roles.sql -f backup/schema.sql -c "set session_replication_role = replica" -f backup/data.sql -d "<connection string of the new project>"`
4. To bring back rows into the existing project instead, apply the repository's migrations to it and load
   `backup/public_data.sql` the same way the workflow's "Prove the backup loads" step does.

The backup files hold contact details: delete the unpacked folder when done, and never commit it.
