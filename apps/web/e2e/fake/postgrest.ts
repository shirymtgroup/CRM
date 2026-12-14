// A small PostgREST in memory: enough of its query language for the reads and writes of apps/web.
// select with embedded resources (`alias:table!hint(columns)`, `(count)`), filters on columns and on embedded rows
// (`company.tasks.done=eq.false`), `or=(…)`, order/limit/offset on the top level and on embeds, exact counts,
// single-object answers, and insert, update and delete with `return=representation`.
// Anything it does not understand throws, so a query the fake cannot answer fails the test instead of passing quietly.

import { resolveJoin, tableShape, type Row, type Value } from './schema.ts';
import type { FakeDb } from './db.ts';

export class PostgrestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: string | null;
  readonly hint: string | null;

  constructor(status: number, code: string, message: string, details: string | null = null, hint: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.hint = hint;
  }

  toJSON() {
    return { code: this.code, message: this.message, details: this.details, hint: this.hint };
  }
}

// ---------------------------------------------------------------- select

type SelectItem =
  | { kind: 'star' }
  | { kind: 'column'; name: string; alias: string }
  | { kind: 'count'; alias: string }
  | { kind: 'embed'; alias: string; table: string; hint: string | null; inner: boolean; items: SelectItem[] };

/** Splits on a separator at depth 0, outside double quotes. */
function splitTop(text: string, separator = ','): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\\' && quoted) {
      current += char + (text[index + 1] ?? '');
      index += 1;
      continue;
    }
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === '(' || char === '{')) depth += 1;
    else if (!quoted && (char === ')' || char === '}')) depth -= 1;
    if (char === separator && depth === 0 && !quoted) {
      parts.push(current);
      current = '';
    } else current += char;
  }
  if (current !== '') parts.push(current);
  return parts.map((part) => part.trim()).filter((part) => part !== '');
}

export function parseSelect(text: string): SelectItem[] {
  return splitTop(text.replace(/\s+/g, '')).map((part): SelectItem => {
    if (part === '*') return { kind: 'star' };
    const open = part.indexOf('(');
    if (open === -1) {
      const [alias, name] = part.includes(':') ? part.split(':') as [string, string] : [part, part];
      const column = name.replace(/::\w+$/, '');
      if (column === 'count') return { kind: 'count', alias: alias === 'count' ? 'count' : alias };
      return { kind: 'column', name: column, alias: alias.replace(/::\w+$/, '') };
    }
    if (!part.endsWith(')')) throw new PostgrestError(400, 'PGRST100', `Cannot parse select item ${part}`);
    const head = part.slice(0, open);
    const inside = part.slice(open + 1, -1);
    const [aliasPart, targetPart] = head.includes(':') ? head.split(':') as [string, string] : [null, head];
    const [table = '', ...marks] = targetPart.split('!');
    const inner = marks.includes('inner');
    const hint = marks.find((mark) => mark !== 'inner' && mark !== 'left') ?? null;
    return { kind: 'embed', alias: aliasPart ?? table, table, hint, inner, items: parseSelect(inside) };
  });
}

// ---------------------------------------------------------------- filters

type Condition =
  | { kind: 'test'; path: string[]; column: string; negate: boolean; operator: string; value: string }
  | { kind: 'group'; logic: 'and' | 'or'; negate: boolean; path: string[]; conditions: Condition[] };

const OPERATORS = new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'in', 'is', 'cs', 'cd', 'ov', 'match', 'imatch', 'fts']);

function unquote(value: string): string {
  return value.startsWith('"') && value.endsWith('"') && value.length >= 2 ? value.slice(1, -1).replace(/\\(.)/g, '$1') : value;
}

/** "status.in.(a,b)" or "accepted_leads.not.is.null" inside an or=(…); the path may name embeds. */
function parseInlineCondition(text: string, basePath: string[]): Condition {
  const logic = /^(not\.)?(and|or)\((.*)\)$/s.exec(text);
  if (logic) {
    return { kind: 'group', logic: logic[2] as 'and' | 'or', negate: Boolean(logic[1]), path: basePath,
      conditions: splitTop(logic[3] ?? '').map((part) => parseInlineCondition(part, basePath)) };
  }
  const tokens = text.split('.');
  const at = tokens.findIndex((token, index) => OPERATORS.has(token) || (token === 'not' && OPERATORS.has(tokens[index + 1] ?? '')));
  if (at < 1) throw new PostgrestError(400, 'PGRST100', `Cannot parse filter ${text}`);
  const negate = tokens[at] === 'not';
  const operator = tokens[negate ? at + 1 : at] ?? '';
  const value = tokens.slice(negate ? at + 2 : at + 1).join('.');
  const names = tokens.slice(0, at);
  return { kind: 'test', path: [...basePath, ...names.slice(0, -1)], column: names.at(-1) ?? '', negate, operator, value };
}

/** One query parameter: `col=op.value`, `a.b.col=not.op.value`, `or=(…)`, `a.or=(…)`. */
function parseParam(key: string, value: string): Condition {
  const names = key.split('.');
  const last = names.at(-1) ?? '';
  const path = names.slice(0, -1);
  if (last === 'or' || last === 'and') {
    const inner = value.startsWith('(') && value.endsWith(')') ? value.slice(1, -1) : value;
    return { kind: 'group', logic: last, negate: false, path, conditions: splitTop(inner).map((part) => parseInlineCondition(part, [])) };
  }
  if (last === 'not.or' || last === 'not.and') throw new PostgrestError(400, 'PGRST100', `Unsupported filter ${key}`);
  const negate = value.startsWith('not.');
  const rest = negate ? value.slice(4) : value;
  const dot = rest.indexOf('.');
  const operator = rest.slice(0, dot);
  if (!OPERATORS.has(operator)) throw new PostgrestError(400, 'PGRST100', `Unknown operator in ${key}=${value}`);
  return { kind: 'test', path, column: last, negate, operator, value: rest.slice(dot + 1) };
}

const DATE_LIKE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)?)?$/;

/** A Postgres array literal ({a,b}) or JSON, as a value. */
function parseStructured(text: string): Value {
  try {
    return JSON.parse(text);
  } catch {
    if (text.startsWith('{') && text.endsWith('}')) return splitTop(text.slice(1, -1)).map(unquote);
    return text;
  }
}

function coerce(literal: string, like: Value): Value {
  const text = unquote(literal);
  if (typeof like === 'boolean') return text === 'true';
  if (typeof like === 'number') return Number(text);
  if (Array.isArray(like) || (typeof like === 'object' && like !== null)) return parseStructured(text);
  return text;
}

function compare(left: Value, right: Value): number {
  if (typeof left === 'string' && typeof right === 'string' && DATE_LIKE.test(left) && DATE_LIKE.test(right)) {
    return Date.parse(left) - Date.parse(right);
  }
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  if (typeof left === 'boolean' && typeof right === 'boolean') return Number(left) - Number(right);
  return String(left) < String(right) ? -1 : String(left) > String(right) ? 1 : 0;
}

const same = (left: Value, right: Value): boolean => (typeof left === 'object' || typeof right === 'object'
  ? JSON.stringify(left) === JSON.stringify(right)
  : compare(left, right) === 0);

function likePattern(pattern: string, flags: string): RegExp {
  const source = unquote(pattern).split('').map((char) => {
    if (char === '*' || char === '%') return '.*';
    if (char === '_') return '.';
    return char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('');
  return new RegExp(`^${source}$`, flags);
}

function contains(container: Value, wanted: Value): boolean {
  if (Array.isArray(container)) {
    const list = Array.isArray(wanted) ? wanted : [wanted];
    return list.every((item) => container.some((element) => same(element, item)));
  }
  if (typeof container === 'object' && container !== null && typeof wanted === 'object' && wanted !== null) {
    return Object.entries(wanted).every(([key, item]) => same((container as Row)[key], item));
  }
  return false;
}

/** Three-valued, as SQL: null when the row's value is null (and the test is not `is`). */
function test(rowValue: Value, operator: string, literal: string): boolean | null {
  if (operator === 'is') {
    const wanted = unquote(literal).toLowerCase();
    if (wanted === 'null') return rowValue === null || rowValue === undefined;
    if (wanted === 'true') return rowValue === true;
    if (wanted === 'false') return rowValue === false;
    if (wanted === 'unknown') return rowValue === null;
    throw new PostgrestError(400, 'PGRST100', `Unsupported is.${literal}`);
  }
  if (rowValue === null || rowValue === undefined) return null;
  switch (operator) {
    case 'eq': return same(rowValue, coerce(literal, rowValue));
    case 'neq': return !same(rowValue, coerce(literal, rowValue));
    case 'gt': return compare(rowValue, coerce(literal, rowValue)) > 0;
    case 'gte': return compare(rowValue, coerce(literal, rowValue)) >= 0;
    case 'lt': return compare(rowValue, coerce(literal, rowValue)) < 0;
    case 'lte': return compare(rowValue, coerce(literal, rowValue)) <= 0;
    case 'like': return likePattern(literal, '').test(String(rowValue));
    case 'ilike': return likePattern(literal, 'i').test(String(rowValue));
    case 'in': {
      const inside = literal.startsWith('(') && literal.endsWith(')') ? literal.slice(1, -1) : literal;
      return splitTop(inside).some((item) => same(rowValue, coerce(item, rowValue)));
    }
    case 'cs': return contains(rowValue, parseStructured(unquote(literal)));
    case 'cd': return contains(parseStructured(unquote(literal)), rowValue);
    case 'ov': {
      const wanted = parseStructured(unquote(literal));
      return Array.isArray(rowValue) && Array.isArray(wanted) && wanted.some((item) => rowValue.some((element) => same(element, item)));
    }
    default: throw new PostgrestError(400, 'PGRST100', `Unsupported operator ${operator}`);
  }
}

/** The value a condition looks at: a column, or an embed's result (only `is null` and `not.is.null` make sense there). */
function valueAt(row: Row, column: string): Value {
  const value = row[column];
  return Array.isArray(value) && value.length === 0 && embedMarker in row && (row[embedMarker] as Set<string>).has(column) ? null : value;
}

const embedMarker = '__embeds';

function evaluate(condition: Condition, row: Row, relativeTo: string[]): boolean | null {
  // A condition about a deeper embed is applied when that embed is computed, not here.
  const path = condition.path.slice(relativeTo.length);
  if (condition.kind === 'group') {
    if (path.length > 0) return true;
    const results = condition.conditions.map((inner) => evaluateInline(inner, row));
    let result: boolean | null;
    if (condition.logic === 'or') result = results.some((item) => item === true) ? true : results.some((item) => item === null) ? null : false;
    else result = results.every((item) => item === true) ? true : results.some((item) => item === false) ? false : null;
    return condition.negate ? (result === null ? null : !result) : result;
  }
  if (path.length > 0) return true;
  const result = test(valueAt(row, condition.column), condition.operator, condition.value);
  return condition.negate ? (result === null ? null : !result) : result;
}

/** A condition inside or=(…): its path (if any) names an embed of this row whose value it tests. */
function evaluateInline(condition: Condition, row: Row): boolean | null {
  if (condition.kind === 'group') return evaluate({ ...condition, path: [] }, row, []);
  let target: Value = row;
  for (const name of condition.path) target = target && typeof target === 'object' ? (target as Row)[name] : undefined;
  if (Array.isArray(target)) {
    // or=(embed.col.eq.x) on a list embed: true when one of its rows matches.
    const results = target.map((item) => evaluateInline({ ...condition, path: [] }, item as Row));
    return results.some((item) => item === true);
  }
  if (target === null || typeof target !== 'object') return null;
  const result = test(valueAt(target as Row, condition.column), condition.operator, condition.value);
  return condition.negate ? (result === null ? null : !result) : result;
}

// ---------------------------------------------------------------- ordering

interface OrderTerm {
  column: string;
  descending: boolean;
  nullsFirst: boolean;
}

function parseOrder(text: string): OrderTerm[] {
  return splitTop(text).map((part) => {
    const [column = '', ...modifiers] = part.split('.');
    const descending = modifiers.includes('desc');
    const nullsFirst = modifiers.includes('nullsfirst') ? true : modifiers.includes('nullslast') ? false : descending;
    return { column, descending, nullsFirst };
  });
}

function sortRows(rows: Row[], terms: readonly OrderTerm[]): Row[] {
  return [...rows].sort((left, right) => {
    for (const term of terms) {
      const a = left[term.column];
      const b = right[term.column];
      const aNull = a === null || a === undefined;
      const bNull = b === null || b === undefined;
      if (aNull && bNull) continue;
      if (aNull || bNull) return (aNull ? -1 : 1) * (term.nullsFirst ? 1 : -1);
      const order = compare(a, b);
      if (order !== 0) return term.descending ? -order : order;
    }
    return 0;
  });
}

// ---------------------------------------------------------------- the query

export interface Modifiers {
  conditions: Condition[];
  /** Keyed by the embed path joined with ".", "" for the top level. */
  order: Map<string, OrderTerm[]>;
  limit: Map<string, number>;
  offset: Map<string, number>;
}

export function readModifiers(params: URLSearchParams): Modifiers {
  const modifiers: Modifiers = { conditions: [], order: new Map(), limit: new Map(), offset: new Map() };
  for (const [key, value] of params) {
    if (key === 'select' || key === 'columns' || key === 'on_conflict') continue;
    const names = key.split('.');
    const last = names.at(-1);
    const path = names.slice(0, -1).join('.');
    if (last === 'order') modifiers.order.set(path, parseOrder(value));
    else if (last === 'limit') modifiers.limit.set(path, Number(value));
    else if (last === 'offset') modifiers.offset.set(path, Number(value));
    else modifiers.conditions.push(parseParam(key, value));
  }
  return modifiers;
}

function keepRow(row: Row, conditions: readonly Condition[], path: readonly string[]): boolean {
  const here = conditions.filter((condition) => condition.path.length === path.length && condition.path.every((name, index) => name === path[index]));
  return here.every((condition) => evaluate(condition, row, [...path]) === true);
}

function window(rows: Row[], modifiers: Modifiers, path: string): Row[] {
  const ordered = modifiers.order.has(path) ? sortRows(rows, modifiers.order.get(path) ?? []) : rows;
  const offset = modifiers.offset.get(path) ?? 0;
  const limit = modifiers.limit.get(path);
  return ordered.slice(offset, limit === undefined ? undefined : offset + limit);
}

/**
 * Builds the embeds of a row (filtered, ordered and limited at their own path), then the projection of the select.
 * Returns null when an `!inner` embed is empty.
 */
const isRow = (row: Row | null): row is Row => row !== null;

function project(db: FakeDb, table: string, row: Row, items: readonly SelectItem[], modifiers: Modifiers, path: string[]): Row | null {
  const embeds: Row = {};
  const embedded = new Set<string>();
  for (const item of items) {
    if (item.kind !== 'embed') continue;
    const join = resolveJoin(table, item.table, item.hint);
    const childPath = [...path, item.alias];
    const key = childPath.join('.');
    let related: Row[];
    if (join.keyOn === 'parent') {
      related = db.rows(item.table).filter((other) => join.fk.columns.every((column, index) => row[column] !== null
        && same(other[join.fk.referencedColumns[index] ?? 'id'], row[column])));
    } else {
      related = db.rows(item.table).filter((other) => join.fk.columns.every((column, index) => other[column] !== null
        && same(other[column], row[join.fk.referencedColumns[index] ?? 'id'])));
    }
    related = related.filter((other) => keepRow(other, modifiers.conditions, childPath));
    const onlyCount = item.items.length === 1 && item.items[0]?.kind === 'count';
    if (onlyCount) {
      embeds[item.alias] = [{ count: related.length }];
      continue;
    }
    const projected = window(related, modifiers, key).flatMap((other) => project(db, item.table, other, item.items, modifiers, childPath) ?? []);
    if (join.single) {
      embeds[item.alias] = projected[0] ?? null;
      if (item.inner && projected.length === 0) return null;
    } else {
      embeds[item.alias] = projected;
      embedded.add(item.alias);
      if (item.inner && projected.length === 0) return null;
    }
  }
  // Conditions on this level may test an embed (`embed=not.is.null`): an empty list embed counts as null.
  const candidate: Row = { ...row, ...embeds, [embedMarker]: embedded };
  if (!keepRow(candidate, modifiers.conditions, path)) return null;
  const result: Row = {};
  for (const item of items) {
    if (item.kind === 'star') Object.assign(result, structuredClone(row));
    else if (item.kind === 'column') result[item.alias] = structuredClone(row[item.name] ?? null);
    else if (item.kind === 'count') result[item.alias] = 1;
    else result[item.alias] = embeds[item.alias];
  }
  return result;
}

export interface RestRequest {
  method: string;
  table: string;
  params: URLSearchParams;
  headers: Record<string, string>;
  body: unknown;
}

export interface RestResponse {
  status: number;
  body: unknown;
  headers: Record<string, string>;
}

function prefer(headers: Record<string, string>): Set<string> {
  return new Set((headers.prefer ?? '').split(',').map((part) => part.trim()).filter(Boolean));
}

function answer(rows: Row[], request: RestRequest, total: number | null, offset: number): RestResponse {
  const wantsObject = (request.headers.accept ?? '').includes('application/vnd.pgrst.object+json');
  const headers: Record<string, string> = {};
  if (total !== null) headers['content-range'] = rows.length === 0 ? `*/${total}` : `${offset}-${offset + rows.length - 1}/${total}`;
  if (request.method === 'HEAD') return { status: 200, body: null, headers };
  if (wantsObject) {
    if (rows.length !== 1) {
      throw new PostgrestError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned', `The result contains ${rows.length} rows`);
    }
    return { status: 200, body: rows[0], headers };
  }
  return { status: request.method === 'POST' ? 201 : 200, body: rows, headers };
}

/** Answers one /rest/v1/<table> request against the fake database. */
export function handleRest(db: FakeDb, request: RestRequest): RestResponse {
  tableShape(request.table);
  const modifiers = readModifiers(request.params);
  const select = parseSelect(request.params.get('select') ?? '*');
  const preferences = prefer(request.headers);
  const counting = preferences.has('count=exact') || preferences.has('count=planned') || preferences.has('count=estimated');
  const representation = preferences.has('return=representation');

  if (request.method === 'GET' || request.method === 'HEAD') {
    const stored = modifiers.order.has('') ? sortRows(db.rows(request.table), modifiers.order.get('') ?? []) : db.rows(request.table);
    const ordered = stored.map((row) => project(db, request.table, row, select, modifiers, [])).filter(isRow);
    const offset = modifiers.offset.get('') ?? 0;
    const limit = modifiers.limit.get('');
    const page = ordered.slice(offset, limit === undefined ? undefined : offset + limit);
    return answer(page, request, counting ? ordered.length : null, offset);
  }

  if (request.method === 'POST') {
    const inputs = (Array.isArray(request.body) ? request.body : [request.body]) as Row[];
    const created = inputs.map((input) => db.insert(request.table, input));
    const rows = representation ? created.map((row) => project(db, request.table, row, select, emptyModifiers(), [])).filter(isRow) : [];
    return answer(rows, request, counting ? rows.length : null, 0);
  }

  const targets = db.rows(request.table).filter((row) => keepRow(row, modifiers.conditions, []));
  if (request.method === 'PATCH') {
    const changed = targets.map((row) => db.update(request.table, row, request.body as Row));
    const rows = representation ? changed.map((row) => project(db, request.table, row, select, emptyModifiers(), [])).filter(isRow) : [];
    return answer(rows, request, null, 0);
  }
  if (request.method === 'DELETE') {
    const removed = targets.map((row) => structuredClone(row));
    for (const row of targets) db.remove(request.table, row);
    return answer(representation ? removed : [], request, null, 0);
  }
  throw new PostgrestError(405, 'PGRST000', `Method ${request.method} is not supported by the fake`);
}

function emptyModifiers(): Modifiers {
  return { conditions: [], order: new Map(), limit: new Map(), offset: new Map() };
}
