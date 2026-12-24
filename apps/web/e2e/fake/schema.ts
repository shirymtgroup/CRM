// The shape of the database as the fake backend needs it, read from the generated types
// (src/shared/supabase/database.types.ts): every public table with its columns (and a default per column) and its
// foreign keys, which decide how an embedded resource like `company:companies(id, name)` is joined.
// Columns added by a migration whose types were not regenerated yet are listed in EXTRA_COLUMNS.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type Value = unknown;
export type Row = Record<string, Value>;

export interface ForeignKey {
  name: string;
  /** The table holding the key. */
  table: string;
  columns: string[];
  referencedTable: string;
  referencedColumns: string[];
  isOneToOne: boolean;
}

export interface TableShape {
  name: string;
  /** Column name to its default for a new row. */
  defaults: Record<string, Value>;
  foreignKeys: ForeignKey[];
}

const TYPES_FILE = fileURLToPath(new URL('../../src/shared/supabase/database.types.ts', import.meta.url));

/** Columns stored as jsonb lists; any other jsonb column starts as an empty object. */
const JSON_LISTS = new Set(['flags', 'unknowns', 'customer_markets', 'customer_types', 'need_types', 'extra_needs', 'false_positives',
  'sectors', 'extra_sectors', 'search_terms', 'exclusions', 'service_codes', 'target_countries', 'skipped']);

/** Columns of migration 12 the generated types may not know yet. */
const EXTRA_COLUMNS: Record<string, Record<string, Value>> = {
  meetings: { attendee_contact_ids: [], attendee_person_ids: [], cancel_reason: null, kind: null },
};

/** Defaults the database itself sets that are not the type's empty value. */
const COLUMN_DEFAULTS: Record<string, Record<string, Value>> = {
  leads: { status: 'needs_review', evidence_check: 'unchecked', relationship_role: 'client', origin: 'research', need_type: 'other' },
  contacts: { status: 'confirmed', preferred_language: 'en' },
  companies: { country: 'Israel', origin: 'manual', industry: '' },
  drafts: { status: 'pending', language: 'en' },
  meetings: { status: 'scheduled', duration_minutes: 60 },
  search_templates: { status: 'paused', default_batch: 10, freshness_days: 180 },
  offerings: { status: 'ready' },
};

function defaultFor(column: string, type: string): Value {
  if (type.includes('| null')) return null;
  if (type.endsWith('[]')) return [];
  if (type.includes('Json')) return JSON_LISTS.has(column) ? [] : {};
  if (type === 'string') return '';
  if (type === 'number') return 0;
  if (type === 'boolean') return false;
  return null;
}

function parse(): Map<string, TableShape> {
  // Git on Windows may check the file out with CRLF line ends; the patterns below expect LF.
  const source = readFileSync(TYPES_FILE, 'utf8').replace(/\r\n/g, '\n');
  const publicPart = source.slice(source.indexOf('  public: {'));
  const tablesPart = publicPart.slice(0, publicPart.indexOf('    Views: {'));
  const tables = new Map<string, TableShape>();
  const tableBlock = /^ {6}(\w+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\}[\s\S]*?Relationships: \[([\s\S]*?)\]\n {6}\}/gm;
  for (const match of tablesPart.matchAll(tableBlock)) {
    const [, name = '', rowBlock = '', relationships = ''] = match;
    const defaults: Record<string, Value> = {};
    for (const line of rowBlock.split('\n')) {
      const column = /^\s*(\w+): (.+)$/.exec(line);
      if (column?.[1] && column[2]) defaults[column[1]] = defaultFor(column[1], column[2].trim());
    }
    Object.assign(defaults, EXTRA_COLUMNS[name], COLUMN_DEFAULTS[name]);
    const foreignKeys: ForeignKey[] = [];
    const fkBlock = /foreignKeyName: "(\w+)"\s+columns: \[([^\]]*)\]\s+isOneToOne: (true|false)\s+referencedRelation: "(\w+)"\s+referencedColumns: \[([^\]]*)\]/g;
    for (const fk of relationships.matchAll(fkBlock)) {
      const list = (text: string | undefined) => (text ?? '').split(',').map((item) => item.trim().replace(/"/g, '')).filter(Boolean);
      foreignKeys.push({ name: fk[1] ?? '', table: name, columns: list(fk[2]), isOneToOne: fk[3] === 'true', referencedTable: fk[4] ?? '',
        referencedColumns: list(fk[5]) });
    }
    tables.set(name, { name, defaults, foreignKeys });
  }
  if (tables.size < 10) throw new Error(`Read only ${tables.size} tables from ${TYPES_FILE}: has its layout changed?`);
  return tables;
}

export const SCHEMA: ReadonlyMap<string, TableShape> = parse();

export function tableShape(name: string): TableShape {
  const shape = SCHEMA.get(name);
  if (!shape) throw new Error(`The fake database has no table "${name}"`);
  return shape;
}

export interface Join {
  /** 'parent': the key is on the parent row (many-to-one). 'child': the key is on the embedded rows (one-to-many). */
  keyOn: 'parent' | 'child';
  /** One row (or null) rather than a list. */
  single: boolean;
  fk: ForeignKey;
}

/**
 * How `target` is embedded under `parent`, as PostgREST resolves it: by the foreign key named in the hint, or by the
 * only foreign key between the two tables. Two candidates without a hint is an error, as in PostgREST.
 */
export function resolveJoin(parent: string, target: string, hint: string | null): Join {
  const candidates: Join[] = [
    ...tableShape(parent).foreignKeys.filter((fk) => fk.referencedTable === target).map((fk): Join => ({ keyOn: 'parent', single: true, fk })),
    ...tableShape(target).foreignKeys.filter((fk) => fk.referencedTable === parent)
      .map((fk): Join => ({ keyOn: 'child', single: fk.isOneToOne, fk })),
  ];
  const matching = hint === null ? candidates : candidates.filter((join) => join.fk.name === hint || join.fk.columns.includes(hint));
  // A self-reference appears twice; keep one.
  const unique = matching.filter((join, index) => matching.findIndex((other) => other.fk.name === join.fk.name && other.keyOn === join.keyOn) === index);
  if (unique.length === 1 && unique[0]) return unique[0];
  if (unique.length === 0) throw new Error(`No relationship between ${parent} and ${target}${hint ? ` named ${hint}` : ''}`);
  throw new Error(`More than one relationship between ${parent} and ${target}: ${unique.map((join) => join.fk.name).join(', ')}; add a hint`);
}
