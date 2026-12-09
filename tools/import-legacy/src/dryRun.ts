// Rehearsal: imports the old file into a throwaway in-process Postgres and compares row counts. Touches nothing real.
// Usage: npm run dry-run -w tools/import-legacy -- <old SQLite file>
import { createDatabase } from '../../../supabase/tests/helpers.mjs';
import { buildImport } from './buildImport.ts';
import { DatabaseSync } from 'node:sqlite';

const file = process.argv[2];
if (!file) throw new Error('Pass the path of the old SQLite file.');
const old = new DatabaseSync(file, { readOnly: true });
const emails = Object.fromEntries((old.prepare('select username from users').all() as { username: string }[])
  .map((user) => [user.username, `${user.username}@rehearsal.invalid`]));
old.close();

const result = buildImport(file, { emails });
const db = await createDatabase();
await db.exec(result.sql);
let failed = false;
for (const [table, expected] of Object.entries(result.counts)) {
  const actual = Number(((await db.query(`select count(*) as n from public.${table}`)).rows[0] as { n: number }).n);
  if (actual !== expected) { failed = true; console.error(`MISMATCH ${table}: expected ${expected}, found ${actual}`); }
}
console.log('Copied:', result.counts);
console.log('Left out:', Object.fromEntries(Object.entries(result.leftOut).filter(([, n]) => n > 0)));
console.log(`SQL size: ${Math.round(result.sql.length / 1024)} KB`);
if (failed) process.exit(1);
console.log('Rehearsal passed: every row arrived and every link and allowed-value rule held.');
