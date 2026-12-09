// Usage: npm run build-sql -w tools/import-legacy -- --db data/ymt.db --out data/import.sql --email <old username>=<e-mail>
// Writes the SQL file and prints row counts. It does not connect to any database.
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { buildImport } from './buildImport.ts';

const { values } = parseArgs({
  options: { db: { type: 'string' }, out: { type: 'string' }, email: { type: 'string', multiple: true } },
});
if (!values.db || !values.out) throw new Error('Both --db <old SQLite file> and --out <SQL file to write> are required.');

const emails: Record<string, string> = {};
for (const pair of values.email ?? []) {
  const [username, email] = pair.split('=');
  if (!username || !email) throw new Error(`--email expects <old username>=<e-mail>, got "${pair}".`);
  emails[username] = email;
}

const result = buildImport(values.db, { emails });
writeFileSync(values.out, result.sql, 'utf8');
console.log('Copied:', result.counts);
console.log('Left out (not in the new app yet):', Object.fromEntries(Object.entries(result.leftOut).filter(([, n]) => n > 0)));
console.log(`SQL written to ${values.out} (${Math.round(result.sql.length / 1024)} KB).`);
