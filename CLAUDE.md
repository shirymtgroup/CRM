# YMT CRM

The rewritten YMT CRM, on branch `main` (the default). A push to `main` deploys automatically after the checks pass (`docs/OPERATIONS.md`, section 10); work on a branch and merge. The plan is `docs/REWRITE_PLAN.md`; postponed features are in
`docs/COMING_SOON.md`. The old app (`client/`, `server/`, `shared/`) stays until the rewrite replaces it.

## Accounts for this project

Everything for this project lives under the **shirymtgroup** GitHub account. Use these accounts through the command
line only. Do not use Claude's connected Supabase, Cloudflare or GitHub connectors for this project: they belong to
other accounts.

| Service | Account | How to reach it |
|---|---|---|
| GitHub | `shirymtgroup`, repository `shirymtgroup/CRM` (remote `origin`) | plain `git`; identity and login are set for this repository only |
| Supabase | organisation `YMT`, project `CRM`, ref `znjrfzrymnwkeeffapvz`, region eu-west-2 (London), free plan | `npx supabase …` (signed in with the GitHub account; the project is linked) |
| Cloudflare | signed up with the same GitHub account | `npx wrangler …` (signed in). The app is the worker `ymt-crm` at https://ymt-crm.ymt-web.workers.dev; deploy with `npx wrangler deploy` from `apps/web` after a build |

- The remote `amitai` (`AmitaiMyers/YMT`) is the old repository, kept for history. Never push to it.
- Supabase commands default to a local Docker stack, which this PC does not have. Pass `--remote` to work on the
  project: `npx supabase db push --remote`, `npx supabase db query --remote --read-only "<sql>"`.
- There is one Supabase project for both development and real use. Rehearse a migration with `npm test -w supabase`
  before `db push`.
- Secrets (passwords, keys, tokens) are typed by the user, never written into files that git tracks.

## Commands

- `npm test -w supabase` – schema and access-rule tests on an in-process Postgres (no Docker).
- `npm test -w tools/import-legacy` – tests of the copy from the old SQLite file.
- `npm run dry-run -w tools/import-legacy -- ../../data/ymt.db` – rehearse the import of the real data.
- `npm test` – the old app's tests. Four fail on Windows with a temp-folder permission error; unrelated to the rewrite.

## Skills

Matt Pocock's engineering skills (TDD, code review, diagnosing bugs, domain modelling and others) are enabled for this
repository in `.claude/settings.json`, as the plugin `mattpocock-skills` from `github.com/mattpocock/skills`. Claude Code
offers to install it the first time the folder is trusted.
