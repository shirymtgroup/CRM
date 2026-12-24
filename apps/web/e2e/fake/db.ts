// The fake database: one in-memory list of rows per table, with the few things the real database does by itself on a
// write (ids, timestamps, who wrote it, the audit log). The gates of the real database live in rpc.ts.

import { PostgrestError } from './postgrest.ts';
import { SCHEMA, tableShape, type Row } from './schema.ts';

/** Tables whose changes the real audit trigger records (supabase/migrations/20261209000002_access.sql). */
const AUDITED = new Set(['profiles', 'settings', 'companies', 'contacts', 'search_templates', 'search_template_versions', 'search_sessions',
  'leads', 'exclusions', 'drafts', 'meetings', 'tasks', 'watch_lists', 'offerings', 'message_templates', 'call_tools', 'call_preps']);

export interface Seed {
  /** The signed-in person (a profile id). */
  me: string;
  /** The fixed "now" of the scenario, ISO. */
  now: string;
  tables: Partial<Record<string, Row[]>>;
}

export class FakeDb {
  readonly me: string;
  readonly nowIso: string;
  private readonly tables = new Map<string, Row[]>();
  private readonly nextIds = new Map<string, number>();

  constructor(seed: Seed) {
    this.me = seed.me;
    this.nowIso = seed.now;
    for (const name of SCHEMA.keys()) this.tables.set(name, []);
    for (const [name, rows] of Object.entries(seed.tables)) {
      for (const row of rows ?? []) this.insert(name, row, { audit: false });
    }
  }

  /** The live rows of a table (the engine reads them; tests may inspect them). */
  rows(table: string): Row[] {
    const rows = this.tables.get(table);
    if (!rows) throw new Error(`The fake database has no table "${table}"`);
    return rows;
  }

  find(table: string, id: unknown): Row | undefined {
    return this.rows(table).find((row) => row.id === id);
  }

  get(table: string, id: unknown): Row {
    const row = this.find(table, id);
    if (!row) throw new Error(`No ${table} row ${String(id)}`);
    return row;
  }

  private nextId(table: string): number {
    const next = this.nextIds.get(table) ?? 1000;
    this.nextIds.set(table, next + 1);
    return next;
  }

  insert(table: string, input: Row, { audit = true }: { audit?: boolean } = {}): Row {
    const shape = tableShape(table);
    const row: Row = { ...structuredClone(shape.defaults), ...structuredClone(input) };
    if ('id' in shape.defaults && (row.id === 0 || row.id === undefined || row.id === null)) {
      row.id = typeof shape.defaults.id === 'number' ? this.nextId(table) : crypto.randomUUID();
    }
    if (typeof row.id === 'number') this.nextIds.set(table, Math.max(this.nextIds.get(table) ?? 1000, row.id + 1));
    for (const column of ['created_at', 'updated_at', 'retrieved_at', 'checked_at']) {
      if (column in shape.defaults && (row[column] === '' || row[column] === undefined)) row[column] = this.nowIso;
    }
    if (audit) this.onInsert(table, row);
    this.rows(table).push(row);
    if (audit) this.audit('insert', table, row, null);
    return row;
  }

  update(table: string, row: Row, changes: Row): Row {
    if (table === 'contacts' && changes.status === 'confirmed' && row.status !== 'confirmed') {
      // The database's rule: one confirmed contact of a name per company.
      const other = this.rows('contacts').find((item) => item !== row && item.status === 'confirmed' && item.company_id === row.company_id
        && String(item.full_name).toLowerCase() === String(row.full_name).toLowerCase());
      if (other) throw new PostgrestError(409, '23505', `${String(row.full_name)} is already a confirmed contact of this company (contact ${String(other.id)}).`, String(other.id));
    }
    const changed = Object.keys(changes).filter((key) => JSON.stringify(row[key]) !== JSON.stringify(changes[key]));
    const before = { ...row };
    Object.assign(row, structuredClone(changes));
    if ('updated_at' in row && changed.length > 0) row.updated_at = this.nowIso;
    if (table === 'leads' && 'stage' in changes && before.stage !== row.stage) row.stage_changed_at = this.nowIso;
    if (changed.length > 0) {
      let detail = changed.sort().join(', ');
      if (changed.includes('status')) detail += ` | status: ${String(before.status)} -> ${String(row.status)}`;
      if (changed.includes('stage')) detail += ` | stage: ${String(before.stage)} -> ${String(row.stage)}`;
      this.audit('update', table, row, detail);
    }
    return row;
  }

  remove(table: string, row: Row): void {
    const rows = this.rows(table);
    const index = rows.indexOf(row);
    if (index >= 0) rows.splice(index, 1);
    this.audit('delete', table, row, null);
  }

  /** What the real database sets on a new row: who wrote it, and the first stage clock. */
  private onInsert(table: string, row: Row): void {
    if (table === 'activities' && row.user_id === null) row.user_id = this.me;
    if (table === 'leads') {
      if (row.owner_id === null && row.origin === 'manual') row.owner_id = this.me;
      if (row.stage !== null && row.stage_changed_at === null) row.stage_changed_at = this.nowIso;
      if (row.status === 'open' && row.decided_at === null) row.decided_at = this.nowIso;
    }
    if (table === 'drafts' && row.created_by === '') row.created_by = this.me;
    if (table === 'exclusions' && row.created_by === null) row.created_by = this.me;
  }

  private audit(action: string, table: string, row: Row, detail: string | null): void {
    if (!AUDITED.has(table)) return;
    const key = table === 'settings' ? row.key : table === 'offerings' ? row.code : row.id;
    this.rows('audit_log').push({
      id: this.nextId('audit_log'), actor_id: this.me, via_agent: false, action, entity: table, entity_id: String(key), detail, created_at: this.nowIso,
    });
  }
}
