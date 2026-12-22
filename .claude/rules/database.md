---
paths:
  - "supabase/migrations/**"
  - "supabase/tests/**"
  - "apps/web/src/shared/supabase/database.types.ts"
---

# Database

A merge to `main` applies pending migrations to the one live project, before the new web app is deployed. So:

- Write a new file numbered after the newest one, and leave the existing files as they are.
- The deployed app has to keep working on the new schema. Add first; remove in a later migration with a
  `-- contract: <what stopped using it, and when>` line (`docs/ARCHITECTURE.md`, section 5).
- Start with `set local lock_timeout = '5s';`, so that a migration that cannot get its lock fails instead of stopping the app.
- A new constraint can fail on real rows. State in the pull request the read-only count to run first
  (`docs/OPERATIONS.md`, section 2, step 3).

With the migration, in the same change:

1. a new table → its row in the matrix of `supabase/tests/policies.test.mjs`, the audit trigger, and the
   `supabase_realtime` publication if a screen shows it live;
2. a new function → `set search_path = ''`, `revoke all … from public, anon`, `grant execute … to authenticated`; if it is
   `security definer`, check the caller first and add it with its reason to `DEFINER_FUNCTIONS`;
3. a gate → tests for the person, their agent, a stranger and a signed-out caller; refuse with `private.fail('<sentence a
   person can act on>')`;
4. `database.types.ts`. The generator reads the linked live project, so before the migration is applied write the new
   entries by hand in its format: `supabase/tests/contract.test.mjs` compares them with the migrations, and
   the CI job `migrations` prints the exact difference from the generator's output.

`npm test -w supabase` runs all of it without Docker.
