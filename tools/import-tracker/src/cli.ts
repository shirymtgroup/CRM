// Usage: npm run build-sql -w tools/import-tracker -- --xlsx <sheet.xlsx> --snapshot <snapshot.json>
//          --out data/tracker/import.sql --report data/tracker/import-report.md [--owner "שיר=Shir"] [--at <ISO time>]
// Writes the SQL file and the report and prints the totals. It does not connect to any database.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { buildImport, type Snapshot } from './buildImport.ts';
import { readTrackerFile } from './sheet.ts';

/** The options both commands share. */
export function parseCommonArgs(args: string[], extra: Record<string, { type: 'string' }> = {}) {
  const { values } = parseArgs({
    args,
    options: {
      xlsx: { type: 'string' }, snapshot: { type: 'string' }, owner: { type: 'string', multiple: true }, at: { type: 'string' }, ...extra,
    },
  });
  if (!values.xlsx || !values.snapshot) throw new Error('Both --xlsx <tracker sheet> and --snapshot <snapshot JSON> are required.');
  const owners: Record<string, string> = {};
  for (const pair of (values.owner as string[] | undefined) ?? []) {
    const at = pair.indexOf('=');
    if (at < 1 || at === pair.length - 1) throw new Error(`--owner expects <name in the sheet>=<profile display name>, got "${pair}".`);
    owners[pair.slice(0, at).trim()] = pair.slice(at + 1).trim();
  }
  return { values: values as Record<string, string | undefined>, owners };
}

export async function prepare(args: string[], extra: Record<string, { type: 'string' }> = {}) {
  const { values, owners } = parseCommonArgs(args, extra);
  const rows = await readTrackerFile(values.xlsx!);
  const snapshot = JSON.parse(readFileSync(values.snapshot!, 'utf8')) as Snapshot;
  const result = buildImport({
    rows, snapshot, owners, importedAt: values.at,
    sourceName: path.basename(values.xlsx!), snapshotName: path.basename(values.snapshot!),
  });
  return { values, snapshot, result };
}

export function printTotals(result: ReturnType<typeof buildImport>) {
  console.log('Totals:', result.totals);
  console.log(`Warnings: ${result.warnings.length}`);
  for (const warning of result.warnings) console.log(`  - ${warning}`);
}

if (import.meta.main) {
  const { values, result } = await prepare(process.argv.slice(2), { out: { type: 'string' }, report: { type: 'string' } });
  if (!values.out || !values.report) throw new Error('Pass --out <SQL file to write> and --report <markdown file to write>.');
  writeFileSync(values.out, result.sql, 'utf8');
  writeFileSync(values.report, result.report, 'utf8');
  printTotals(result);
  console.log(`SQL written to ${values.out} (${Math.round(result.sql.length / 1024)} KB); report written to ${values.report}.`);
}
