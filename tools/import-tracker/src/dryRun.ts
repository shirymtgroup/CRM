// Rehearsal: npm run dry-run -w tools/import-tracker -- [--part companies|funds|excluded] --xlsx <sheet.xlsx> --snapshot <snapshot.json>
//              [--owner …] [--at …]   (no --xlsx for --part excluded; see cli.ts for the order of the parts)
// Builds the SQL, runs it twice on a throwaway in-process Postgres that mirrors the snapshot, prints the row counts per
// table and checks the import's promises. Exits non-zero on any failure. Touches nothing real.
import { prepare, printTotals } from './cli.ts';
import { rehearse, rowsOf } from './rehearse.ts';
import { rehearsePart } from './rehearsePart.ts';

const prepared = await prepare(process.argv.slice(2));
if (prepared.part !== 'companies') {
  const { result, snapshot } = prepared;
  printTotals(result);
  const rehearsal = await rehearsePart(result, snapshot);
  console.log('\nRows per table (before → after the first run):');
  for (const [table, { before, after }] of Object.entries(rehearsal.counts)) {
    console.log(`  ${table.padEnd(12)} ${String(before).padStart(5)} → ${String(after).padStart(5)}${after !== before ? `  (+${after - before})` : ''}`);
  }
  console.log(`\nCompanies this part touched: ${Object.values(rehearsal.boardSpread).reduce((a, b) => a + b, 0)}`);
  console.log('  board status:', rehearsal.boardSpread);
  console.log('  reapproach:  ', rehearsal.reapproachSpread);
  console.log(`  exclusion entries the database linked to a company of this part: ${rehearsal.linkedExclusions}`);
  if (rehearsal.failures.length > 0) {
    console.error(`\nRehearsal FAILED (${rehearsal.failures.length}):`);
    for (const failure of rehearsal.failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log(`\nRehearsal passed (${prepared.part}): every company is there once with the expected board status and reapproach;`);
  console.log('nothing else changed (existing leads, tasks and activities untouched); the second run changed nothing.');
  process.exit(0);
}
const { snapshot, result } = prepared;
printTotals(result);
const { before, after, failures } = await rehearse(result, snapshot);

console.log('\nRows per table (before → after the first run):');
for (const table of Object.keys(before)) {
  const from = rowsOf(before, table).length;
  const to = rowsOf(after, table).length;
  if (from !== 0 || to !== 0) console.log(`  ${table.padEnd(26)} ${String(from).padStart(5)} → ${String(to).padStart(5)}${to !== from ? `  (+${to - from})` : ''}`);
}
if (failures.length > 0) {
  console.error(`\nRehearsal FAILED (${failures.length}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('\nRehearsal passed: every sheet company is there once with the sheet\'s board status, owner, mandate and reapproach;');
console.log('nothing outside the sheet changed; the second run changed nothing.');
