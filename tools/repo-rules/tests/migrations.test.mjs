// docs/CODING_STANDARDS.md, "Migrations". What a migration builds is tested in supabase/tests; that an applied one is
// never edited is checked in CI against main (.github/workflows/ci.yml, "No applied migration was changed").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filesIn, read } from '../src/repo.mjs';

const files = filesIn('supabase/migrations').map((file) => file.split('/').pop());

test('a migration is named <date><number>_<what_it_does>.sql, each version once', () => {
  assert.ok(files.length > 10);
  assert.deepEqual(files.filter((file) => !/^20\d{6}\d{6}_[a-z0-9_]+\.sql$/.test(file)), []);
  assert.equal(new Set(files.map((file) => file.slice(0, 14))).size, files.length, 'two migrations have the same version');
});

/** The SQL without its comments and without the bodies of functions, where a delete is a rule and not a migration. */
const statements = (sql) => sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(\$\w*\$)[\s\S]*?\1/g, '');
const BREAKING = /\bdrop\s+(table|column|view|schema|type)\b|\bdrop\s+function\b|\brename\s+(to|column)\b|\balter\s+column\s+\w+\s+(set\s+data\s+)?type\b|\btruncate\b|\bdelete\s+from\b/i;

test('the check for breaking statements reads SQL, not comments or function bodies', () => {
  assert.match(statements('alter table public.tasks drop column done;'), BREAKING);
  assert.match(statements('alter table public.tasks rename to jobs;'), BREAKING);
  assert.doesNotMatch(statements('-- drop table x\ncreate function f() returns void language sql as $$ delete from t $$;'), BREAKING);
  assert.doesNotMatch(statements('drop policy p on public.tasks; drop index i;'), BREAKING);
});

// The migrations before these rules; the live project has applied them.
const BEFORE_THE_RULE = '20261221000001';
const newer = files.filter((file) => file.slice(0, 14) > BEFORE_THE_RULE);

test('a migration that removes or renames something says why the deployed app survives it', () => {
  const silent = newer.filter((file) => {
    const sql = read(`supabase/migrations/${file}`);
    return BREAKING.test(statements(sql)) && !/^-- contract: \S.{20,}/m.test(sql);
  });
  assert.deepEqual(silent, [], 'the database changes before the app does: add a line "-- contract: <what stopped using it, and when that was deployed>"');
});

test('a migration sets a lock timeout: one that waits for a lock makes the whole app wait behind it', () => {
  const waiting = newer.filter((file) => !/^\s*set local lock_timeout = '\d+m?s';/.test(statements(read(`supabase/migrations/${file}`))));
  assert.deepEqual(waiting, [], "start the file with: set local lock_timeout = '5s';");
});
