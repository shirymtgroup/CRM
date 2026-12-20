// The rehearsal of the funds and excluded parts: the database the companies part rehearses on (every migration, the
// snapshot's rows), the part's SQL run twice. Checks what the part promises, with the board status computed in SQL
// (private.board_status of the current lead). Touches nothing real.
import type { PGlite } from '@electric-sql/pglite';
import type { Snapshot } from './buildImport.ts';
import type { PartResult } from './companyIndex.ts';
import { changedTables, databaseFromSnapshot, dumpTables, run } from './rehearse.ts';

type Db = PGlite;
type Row = Record<string, unknown>;

const byId = (rows: Row[]) => new Map(rows.map((row) => [Number(row.id), row]));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** A table of a dump; empty when the dump has none. */
const rows = (dump: Record<string, Row[]>, table: string): Row[] => dump[table] ?? [];
const empty = (value: unknown) => value === null || value === undefined || String(value).trim() === '';

/** The tables the dry run counts. */
export const COUNTED_TABLES = ['companies', 'leads', 'contacts', 'activities', 'tasks', 'exclusions'] as const;

/** What the board shows for every company, computed by the database: company id -> board status. */
export async function boardStatuses(db: Db): Promise<Map<number, string>> {
  const { rows } = await db.query<{ id: number; board: string }>(`
    select c.id, case when l.id is null then 'no_lead'
                      else private.board_status(l.status, l.stage, l.close_reason, l.approach_step) end as board
    from public.companies c
    left join lateral (select * from public.leads l where l.company_id = c.id
                       order by (l.status = 'open') desc, l.created_at desc, l.id desc limit 1) l on true`);
  return new Map(rows.map((r) => [Number(r.id), r.board]));
}

/** The checks after the first run. `boards`: boardStatuses() after it. Returns the failures and the touched companies. */
export function checkPart(result: PartResult, before: Record<string, Row[]>, after: Record<string, Row[]>, boards: Map<number, string>) {
  const failures: string[] = [];
  const fail = (text: string) => failures.push(text);
  const touched = new Set<number>();

  for (const expected of result.expectations) {
    let company: Row | undefined;
    if (expected.companyId !== null) {
      company = byId(rows(after, 'companies')).get(expected.companyId);
    } else {
      const found = rows(after, 'companies').filter((c) => (c.name_keys as string[]).includes(expected.nameKey));
      if (found.length !== 1) fail(`${expected.label}: ${found.length} companies have its name key, expected 1.`);
      company = found[0];
    }
    if (!company) { fail(`${expected.label}: no company after the import.`); continue; }
    const id = Number(company.id);
    if (touched.has(id)) fail(`${expected.label}: company #${id} is already another one's.`);
    touched.add(id);
    if (boards.get(id) !== expected.board) fail(`${expected.label}: the board shows ${boards.get(id)}, expected ${expected.board}.`);
    if ((company.reapproach ?? null) !== expected.reapproach) fail(`${expected.label}: reapproach ${company.reapproach}, expected ${expected.reapproach}.`);
  }

  // Companies the part does not name: exactly as they were.
  const afterCompanies = byId(rows(after, 'companies'));
  for (const row of rows(before, 'companies')) {
    if (touched.has(Number(row.id))) continue;
    if (!same(row, afterCompanies.get(Number(row.id)))) fail(`Company #${row.id} (${row.name}) is not in this part but changed.`);
  }
  // Leads, tasks and activities that were there: never changed. Contacts: only empty fields of named companies filled.
  for (const table of ['leads', 'tasks', 'activities']) {
    const afterRows = byId(rows(after, table));
    for (const row of rows(before, table)) if (!same(row, afterRows.get(Number(row.id)))) fail(`${table} #${row.id} was there before and changed.`);
  }
  const afterContacts = byId(rows(after, 'contacts'));
  let filled = 0;
  for (const row of rows(before, 'contacts')) {
    const now = afterContacts.get(Number(row.id));
    if (same(row, now)) continue;
    if (!now || !touched.has(Number(row.company_id))) { fail(`contacts #${row.id} is not in this part but changed.`); continue; }
    filled += 1;
    for (const [column, value] of Object.entries(row)) {
      if (!empty(value) && !same(value, now[column]) && column !== 'updated_at') fail(`contacts #${row.id}: ${column} had a value and changed.`);
    }
  }
  if (filled !== result.contactsFilled) fail(`contacts: ${filled} existing contacts filled in, expected ${result.contactsFilled}.`);

  // Row counts.
  for (const [table, added] of Object.entries(result.added)) {
    if (rows(after, table).length !== rows(before, table).length + added) fail(`${table}: ${rows(after, table).length} rows, expected ${rows(before, table).length + added}.`);
  }
  // Exclusions: the same entries; the only change allowed is the database's link of an unlinked "company" entry to a
  // company of this part (trigger link_company_exclusion).
  const afterExclusions = byId(rows(after, 'exclusions'));
  let linked = 0;
  if (rows(after, 'exclusions').length !== rows(before, 'exclusions').length) fail(`exclusions: ${rows(after, 'exclusions').length} rows, was ${rows(before, 'exclusions').length}.`);
  for (const row of rows(before, 'exclusions')) {
    const now = afterExclusions.get(Number(row.id));
    if (same(row, now)) continue;
    if (now && row.kind === 'company' && row.company_id === null && touched.has(Number(now.company_id))
        && same({ ...row, company_id: now.company_id }, now)) {
      linked += 1;
    } else {
      fail(`exclusions #${row.id} changed.`);
    }
  }
  for (const table of Object.keys(before)) {
    if ([...COUNTED_TABLES, 'audit_log'].includes(table)) continue;
    if (rows(before, table).length !== rows(after, table).length) fail(`${table}: ${rows(after, table).length} rows, was ${rows(before, table).length}.`);
  }
  return { failures, touched, linked };
}

/** Counts of a list of values, most first. */
const spread = (values: readonly unknown[]) => Object.fromEntries(Object.entries(values.reduce<Record<string, number>>((m, v) => {
  const key = String(v ?? 'empty');
  return { ...m, [key]: (m[key] ?? 0) + 1 };
}, {})).sort(([, a], [, b]) => b - a));

/** Runs the part's SQL twice on a database mirroring the snapshot and checks everything. */
export async function rehearsePart(result: PartResult, snapshot: Snapshot) {
  const db = await databaseFromSnapshot(snapshot);
  const before = await dumpTables(db);
  await run(db, result.sql);
  const after = await dumpTables(db);
  const boards = await boardStatuses(db);
  const { failures, touched, linked } = checkPart(result, before, after, boards);
  await run(db, result.sql);
  const again = await dumpTables(db);
  for (const table of changedTables(after, again)) failures.push(`The second run changed ${table}.`);
  await db.close();
  const companies = rows(after, 'companies').filter((c) => touched.has(Number(c.id)));
  return {
    before, after, failures, linkedExclusions: linked,
    counts: Object.fromEntries(COUNTED_TABLES.map((t) => [t, { before: rows(before, t).length, after: rows(after, t).length }])),
    boardSpread: spread(companies.map((c) => boards.get(Number(c.id)))),
    reapproachSpread: spread(companies.map((c) => c.reapproach)),
  };
}
