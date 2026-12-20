// Rehearsal: npm run dry-run -w tools/import-tracker -- --xlsx <sheet.xlsx> --snapshot <snapshot.json> [--owner …] [--at …]
// Builds the SQL, runs it twice on a throwaway in-process Postgres that mirrors the snapshot, prints the row counts per
// table and checks the import's promises. Exits non-zero on any failure. Touches nothing real.
import { prepare, printTotals } from './cli.ts';
import { rehearse } from './rehearse.ts';

const { snapshot, result } = await prepare(process.argv.slice(2));
printTotals(result);
const { before, after, failures } = await rehearse(result, snapshot);

console.log('\nRows per table (before → after the first run):');
for (const table of Object.keys(before)) {
  const from = before[table].length;
  const to = after[table].length;
  if (from !== 0 || to !== 0) console.log(`  ${table.padEnd(26)} ${String(from).padStart(5)} → ${String(to).padStart(5)}${to !== from ? `  (+${to - from})` : ''}`);
}
if (failures.length > 0) {
  console.error(`\nRehearsal FAILED (${failures.length}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nRehearsal passed: every sheet company is there once with the sheet\'s board status, owner, mandate and reapproach;');
console.log('nothing outside the sheet changed; the second run changed nothing.');
