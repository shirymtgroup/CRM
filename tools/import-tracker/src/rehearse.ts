// The rehearsal: a throwaway in-process Postgres with every migration, the snapshot's rows loaded so it mirrors the live
// project, then the import's SQL run twice. Checks what the import promises. Touches nothing real.
import { boardStatus, currentLead, normalizeName } from '@ymt/domain';
import type { PGlite } from '@electric-sql/pglite';
import { createDatabase as createDatabaseUntyped } from '../../../supabase/tests/helpers.mjs';
import type { CompanyPlan, ImportResult, Snapshot } from './buildImport.ts';

type Db = PGlite;
type Row = Record<string, unknown>;
const createDatabase = createDatabaseUntyped as () => Promise<Db>;

/** Tables the snapshot holds, in an order where every reference points back. */
export const SNAPSHOT_TABLES = ['profiles', 'search_templates', 'companies', 'contacts', 'leads', 'activities', 'tasks', 'exclusions'] as const;

/**
 * Loads the snapshot's rows as they are. Triggers and foreign keys are off while loading (session_replication_role
 * replica): the rows are a copy, not new history, and the snapshot leaves out tables they point at (search sessions,
 * evidence sources). Columns the snapshot does not have (the new migration's) get their defaults.
 */
export async function loadSnapshot(db: Db, snapshot: Snapshot) {
  await db.exec('set session_replication_role = replica');
  try {
    for (const table of SNAPSHOT_TABLES) {
      const rows = snapshot[table] ?? [];
      if (rows.length === 0) continue;
      const { rows: columns } = await db.query<{ column_name: string }>(
        `select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 and is_generated = 'NEVER'`, [table]);
      const known = new Set(columns.map((c) => c.column_name));
      const present = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((column) => known.has(column));
      const list = present.map((column) => `"${column}"`).join(', ');
      await db.query(`insert into public.${table} (${list}) overriding system value
        select ${list} from jsonb_populate_recordset(null::public.${table}, $1::jsonb)`, [JSON.stringify(rows)]);
      if (known.has('id') && table !== 'profiles') {
        await db.exec(`select setval(pg_get_serial_sequence('public.${table}', 'id'), (select max(id) from public.${table}))`);
      }
    }
  } finally {
    await db.exec('set session_replication_role = origin');
  }
}

/**
 * The snapshot leaves out tables its rows point at (search template versions, search sessions, evidence sources,
 * meetings). Postgres re-checks a row's foreign keys when a row written earlier in the same transaction is updated
 * again, so those keys would fail here though they hold in the live project. The rehearsal drops exactly those keys;
 * the import never writes these columns.
 */
async function dropKeysToMissingTables(db: Db) {
  const { rows } = await db.query<{ table_name: string; name: string }>(`
    select c.conrelid::regclass::text as table_name, c.conname as name from pg_constraint c
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace
      and c.conrelid::regclass::text = any($1) and not (c.confrelid::regclass::text = any($1))`,
  [SNAPSHOT_TABLES.map((t) => `${t}`)]);
  for (const row of rows) await db.exec(`alter table ${row.table_name} drop constraint "${row.name}"`);
}

/** A fresh database with every migration and the snapshot loaded. */
export async function databaseFromSnapshot(snapshot: Snapshot): Promise<Db> {
  const db = await createDatabase();
  await dropKeysToMissingTables(db);
  await loadSnapshot(db, snapshot);
  return db;
}

/** Runs SQL; a database error comes back as one readable line (the message, the detail and where it happened). */
export async function run(db: Db, sql: string) {
  try {
    await db.exec(sql);
  } catch (error) {
    const e = error as { message: string; detail?: string; where?: string };
    throw new Error([e.message, e.detail, e.where?.split('\n')[0]].filter(Boolean).join(' · '));
  }
}

/** Every row of every public table, keyed by table, sorted by primary key. */
export async function dumpTables(db: Db): Promise<Record<string, Row[]>> {
  const { rows: tables } = await db.query<{ table_name: string }>(
    `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`);
  const dump: Record<string, Row[]> = {};
  for (const { table_name: table } of tables) {
    const { rows } = await db.query<{ row: Row }>(`select to_jsonb(t) as row from public.${table} t order by 1`);
    dump[table] = rows.map((r) => r.row);
  }
  return dump;
}

/** The rows of one table of a dump. A table that is not in it is a mistake here, not an empty table. */
export function rowsOf(dump: Record<string, Row[]>, table: string): Row[] {
  const rows = dump[table];
  if (rows === undefined) throw new Error(`The dump has no table ${table}.`);
  return rows;
}

const byId = (rows: Row[]) => new Map(rows.map((row) => [Number(row.id), row]));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The checks after the first run. Returns the failures (empty when all hold). */
export function checkImport(result: ImportResult, before: Record<string, Row[]>, after: Record<string, Row[]>): string[] {
  const failures: string[] = [];
  const fail = (text: string) => failures.push(text);
  const kept = result.plans.filter((plan) => plan.leftOut === null);
  const profiles = new Map(rowsOf(after, 'profiles').map((p) => [String(p.display_name), String(p.id)]));
  const companyOf = (plan: CompanyPlan): Row | null => {
    if (plan.companyId !== null) return byId(rowsOf(after, 'companies')).get(plan.companyId) ?? null;
    const key = normalizeName(plan.row.name);
    const found = rowsOf(after, 'companies').filter((c) => (c.name_keys as string[]).includes(key));
    if (found.length !== 1) fail(`Row ${plan.row.row} (${plan.row.name}): ${found.length} companies have its name key, expected 1.`);
    return found[0] ?? null;
  };

  const sheetIds = new Set<number>();
  for (const plan of kept) {
    const company = companyOf(plan);
    if (!company) { fail(`Row ${plan.row.row} (${plan.row.name}): no company after the import.`); continue; }
    const id = Number(company.id);
    if (sheetIds.has(id)) fail(`Row ${plan.row.row} (${plan.row.name}): company #${id} is already another row's.`);
    sheetIds.add(id);
    const leads = rowsOf(after, 'leads').filter((lead) => Number(lead.company_id) === id)
      .map((lead): Row & { status: string; created_at: string } => ({ ...lead, status: String(lead.status), created_at: String(lead.created_at) }));
    const lead = currentLead(leads);
    const status = boardStatus(lead === null ? null : {
      status: lead.status, stage: lead.stage as string | null, close_reason: lead.close_reason as string | null,
      approach_step: lead.approach_step as string | null,
    });
    if (status !== plan.status) fail(`Row ${plan.row.row} (${plan.row.name}): the board shows ${status}, the sheet says ${plan.status}.`);
    if (plan.ownerName !== null && company.outreach_owner_id !== profiles.get(plan.ownerName)) {
      fail(`Row ${plan.row.row} (${plan.row.name}): owner is ${company.outreach_owner_id}, expected ${plan.ownerName}.`);
    }
    if (!same(company.search_template_codes, plan.templateCodes)) {
      fail(`Row ${plan.row.row} (${plan.row.name}): mandate ${JSON.stringify(company.search_template_codes)}, expected ${JSON.stringify(plan.templateCodes)}.`);
    }
    if ((company.reapproach ?? null) !== plan.reapproach) fail(`Row ${plan.row.row} (${plan.row.name}): reapproach ${company.reapproach}, expected ${plan.reapproach}.`);
  }

  // Companies outside the sheet, and their leads, contacts, tasks: exactly as they were.
  const beforeCompanies = byId(rowsOf(before, 'companies'));
  const afterCompanies = byId(rowsOf(after, 'companies'));
  for (const [id, row] of beforeCompanies) {
    if (sheetIds.has(id)) continue;
    if (!same(row, afterCompanies.get(id))) fail(`Company #${id} (${row.name}) is not in the sheet but changed.`);
  }
  for (const table of ['leads', 'contacts', 'tasks', 'activities']) {
    const afterRows = byId(rowsOf(after, table));
    for (const row of rowsOf(before, table)) {
      if (sheetIds.has(Number(row.company_id))) continue;
      if (!same(row, afterRows.get(Number(row.id)))) fail(`${table} #${row.id} belongs to a company outside the sheet but changed.`);
    }
  }

  // Row counts.
  const t = result.totals;
  const expected: Record<string, number> = {
    companies: rowsOf(before, 'companies').length + t.newCompanies,
    leads: rowsOf(before, 'leads').length + t.leadsCreated,
    contacts: rowsOf(before, 'contacts').length + t.contactsCreated,
    tasks: rowsOf(before, 'tasks').length + t.tasksCreated,
  };
  for (const [table, count] of Object.entries(expected)) {
    if (rowsOf(after, table).length !== count) fail(`${table}: ${rowsOf(after, table).length} rows, expected ${count}.`);
  }
  const beforeActivities = new Set(rowsOf(before, 'activities').map((a) => Number(a.id)));
  const added = rowsOf(after, 'activities').filter((a) => !beforeActivities.has(Number(a.id)));
  const touches = added.filter((a) => String(a.summary).includes('יובא מהגיליון'));
  const others = added.filter((a) => !String(a.summary).includes('יובא מהגיליון') && !(a.channel === 'note' && String(a.summary).startsWith('stage: ')));
  if (touches.length !== t.activitiesCreated) fail(`activities: ${touches.length} last touches added, expected ${t.activitiesCreated}.`);
  if (others.length > 0) fail(`activities: ${others.length} unexpected activities added.`);
  for (const table of Object.keys(before)) {
    if (['companies', 'leads', 'contacts', 'tasks', 'activities', 'audit_log'].includes(table)) continue;
    if (rowsOf(before, table).length !== rowsOf(after, table).length) fail(`${table}: ${rowsOf(after, table).length} rows, was ${rowsOf(before, table).length}.`);
  }
  // A closed lead's dates come from the sheet or the CRM, never the moment the SQL runs (later than the import time).
  for (const lead of rowsOf(after, 'leads')) {
    if (lead.status !== 'lost' || !sheetIds.has(Number(lead.company_id))) continue;
    for (const column of ['closed_at', 'stage_changed_at', 'last_activity_at']) {
      if (lead[column] && new Date(String(lead[column])).getTime() > new Date(result.importedAt).getTime()) {
        fail(`Lead #${lead.id} (closed): ${column} ${lead[column]} is after the import time ${result.importedAt}.`);
      }
    }
  }
  return failures;
}

/** Tables whose rows differ between two dumps (for the second run, which must change nothing). */
export function changedTables(first: Record<string, Row[]>, second: Record<string, Row[]>): string[] {
  return Object.keys({ ...first, ...second }).filter((table) => !same(first[table], second[table]));
}

/** Runs the import twice on a database mirroring the snapshot and checks everything. */
export async function rehearse(result: ImportResult, snapshot: Snapshot) {
  const db = await databaseFromSnapshot(snapshot);
  const before = await dumpTables(db);
  await run(db, result.sql);
  const after = await dumpTables(db);
  const failures = checkImport(result, before, after);
  await run(db, result.sql);
  const again = await dumpTables(db);
  for (const table of changedTables(after, again)) failures.push(`The second run changed ${table}.`);
  await db.close();
  return { before, after, failures };
}
