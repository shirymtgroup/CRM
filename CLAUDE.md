# YMT CRM

The rewritten YMT CRM, on branch `main` (the default). A push to `main` deploys automatically after the checks pass (`docs/OPERATIONS.md`, section 10); work on a branch and merge. The plan is `docs/REWRITE_PLAN.md`; postponed features are in
`docs/COMING_SOON.md`. The old app (`client/`, `server/`, `shared/`) stays until the rewrite replaces it.

## Standards

- `docs/ARCHITECTURE.md`: where code belongs and which part may use which. Read it before adding a table, a gate, an area,
  a package or a dependency between them.
- `docs/CODING_STANDARDS.md`: how code, SQL, tests and workflows are written. Read it before a review and before changing
  a lint rule or a check.
- `docs/DESIGN_PRACTICES.md`: shaping modules and screens. Read part A before a refactor, part B before a new screen.
- `.claude/rules/` holds the short version per kind of file and loads by itself.

Before pushing, `npm run verify` is green. If a check stands in the way, change the code; if the rule is wrong, change the
document, the check and the code together and say so in the pull request.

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

- `npm run verify` – every fast check at once: lint, types and tests of all workspaces (not the build, the browser tests or
  the old app). `verify:static` is lint and types only.
- `npm test -w tools/repo-rules` – the architecture, migration, workflow and document rules.
- `npm test -w supabase` – schema and access-rule tests on an in-process Postgres (no Docker).
- `npm test -w tools/import-legacy` – tests of the copy from the old SQLite file.
- `npm run dry-run -w tools/import-legacy -- ../../data/ymt.db` – rehearse the import of the real data.
- `npm test` – the old app's tests. Four fail on Windows with a temp-folder permission error; unrelated to the rewrite.

## Skills

Matt Pocock's engineering skills (TDD, code review, diagnosing bugs, domain modelling and others) are enabled for this
repository in `.claude/settings.json`, as the plugin `mattpocock-skills` from `github.com/mattpocock/skills`. Claude Code
offers to install it the first time the folder is trusted.
