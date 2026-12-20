// Usage: npm run build-sql -w tools/import-tracker -- [--part companies|funds|excluded] --xlsx <sheet.xlsx> --snapshot <snapshot.json>
//          --out data/tracker/import.sql --report data/tracker/import-report.md [--owner "שיר=Shir"] [--at <ISO time>]
//          [--same-firm "<firm as a row writes it>=<the firm it belongs to>"]   (funds only)
// Writes the SQL file and the report and prints the totals. It does not connect to any database.
// Parts (each its own SQL transaction and report; run them in this order, each on a snapshot taken after the one before ran):
//   companies (default)  the sheet tab "חברות"
//   funds                the sheet tab "קרנות PE-VC": one company per firm, a contact per person, a lead when the company has none
//   excluded             the exclusion lists (kinds company and shepha) of the snapshot onto the board as "do not approach";
//                        no --xlsx. Take its snapshot after the funds SQL ran, so it sees the companies that part made.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { buildImport, type ImportResult, type Snapshot } from './buildImport.ts';
import { buildExcluded } from './buildExcluded.ts';
import { buildFunds } from './buildFunds.ts';
import type { PartResult } from './companyIndex.ts';
import { readFundsFile } from './fundsSheet.ts';
import { readTrackerFile } from './sheet.ts';

export const PARTS = ['companies', 'funds', 'excluded'] as const;
export type Part = (typeof PARTS)[number];

/** The options both commands share. */
export function parseCommonArgs(args: string[], extra: Record<string, { type: 'string' }> = {}) {
  const { values } = parseArgs({
    args,
    options: {
      xlsx: { type: 'string' }, snapshot: { type: 'string' }, owner: { type: 'string', multiple: true }, at: { type: 'string' },
      part: { type: 'string' }, 'same-firm': { type: 'string', multiple: true }, ...extra,
    },
  });
  const part = (values.part ?? 'companies') as Part;
  if (!PARTS.includes(part)) throw new Error(`--part must be one of ${PARTS.join(', ')}; got "${values.part}".`);
  if (part === 'excluded') {
    if (!values.snapshot) throw new Error('--snapshot <snapshot JSON> is required.');
  } else if (!values.xlsx || !values.snapshot) {
    throw new Error('Both --xlsx <tracker sheet> and --snapshot <snapshot JSON> are required.');
  }
  const owners: Record<string, string> = {};
  for (const pair of (values.owner as string[] | undefined) ?? []) {
    const at = pair.indexOf('=');
    if (at < 1 || at === pair.length - 1) throw new Error(`--owner expects <name in the sheet>=<profile display name>, got "${pair}".`);
    owners[pair.slice(0, at).trim()] = pair.slice(at + 1).trim();
  }
  // Funds only: a person the sheet lists under another name of the same fund joins that fund's company.
  const sameFirm: Record<string, string> = {};
  for (const pair of (values['same-firm'] as string[] | undefined) ?? []) {
    const at = pair.indexOf('=');
    if (at < 1 || at === pair.length - 1) throw new Error(`--same-firm expects <firm as the row writes it>=<the firm it belongs to>, got "${pair}".`);
    sameFirm[pair.slice(0, at).trim()] = pair.slice(at + 1).trim();
  }
  delete values['same-firm'];
  return { values: values as Record<string, string | undefined>, owners, part, sameFirm };
}

export type Prepared = { values: Record<string, string | undefined>; snapshot: Snapshot } & (
  | { part: 'companies'; result: ImportResult }
  | { part: 'funds' | 'excluded'; result: PartResult });

export async function prepare(args: string[], extra: Record<string, { type: 'string' }> = {}): Promise<Prepared> {
  const { values, owners, part, sameFirm } = parseCommonArgs(args, extra);
  const snapshot = JSON.parse(readFileSync(values.snapshot!, 'utf8')) as Snapshot;
  const snapshotName = path.basename(values.snapshot!);
  if (part === 'excluded') {
    return { values, snapshot, part, result: buildExcluded({ snapshot, importedAt: values.at, snapshotName }) };
  }
  if (part === 'funds') {
    const rows = await readFundsFile(values.xlsx!);
    return { values, snapshot, part, result: buildFunds({ rows, snapshot, owners, sameFirm, importedAt: values.at, sourceName: path.basename(values.xlsx!), snapshotName }) };
  }
  const rows = await readTrackerFile(values.xlsx!);
  const result = buildImport({
    rows, snapshot, owners, importedAt: values.at,
    sourceName: path.basename(values.xlsx!), snapshotName,
  });
  return { values, snapshot, part, result };
}

export function printTotals(result: { totals: unknown; warnings: string[] }) {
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
