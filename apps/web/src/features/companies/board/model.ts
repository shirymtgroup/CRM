// The companies board without its screen: which companies a person sees (search, owner, kind, hide closed), how they are
// grouped (status, owner, mandate, approach again, segment) and sorted (empties last either way), and the few values
// the board derives from the rows the database returns (the next step, the last touch, the mandate's label, overdue).

import { BOARD_STATUSES, REAPPROACH, type BoardStatus, type CompanyKind } from '@ymt/domain';
import type { BoardTask, CompanyListRow } from '../types.ts';

export const GROUP_BYS = ['status', 'owner', 'mandate', 'reapproach', 'segment'] as const;
export type GroupBy = (typeof GROUP_BYS)[number];

export const SORT_KEYS = ['name', 'status', 'owner', 'contact', 'last_touch', 'next_step', 'next_date', 'mandate', 'reapproach', 'segment'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export interface BoardSort {
  key: SortKey;
  direction: 'asc' | 'desc';
}

/** Board statuses of a closed company: lost (any reason) or rejected. "Hide closed" leaves them out. */
export const CLOSED_BOARD_STATUSES: readonly BoardStatus[] = ['not_interested', 'no_answer', 'not_relevant', 'closed_other', 'rejected'];
export const isClosedStatus = (status: BoardStatus): boolean => CLOSED_BOARD_STATUSES.includes(status);

/** The owner filter: everyone, nobody assigned, or one profile id. */
export type OwnerFilter = { kind: 'all' } | { kind: 'none' } | { kind: 'person'; id: string };

export interface BoardFilters {
  search: string;
  owner: OwnerFilter;
  /** Companies only or funds only; null shows both. */
  kind: CompanyKind | null;
  hideClosed: boolean;
}

/** The key of the "no value" group (no owner, no mandate, no approach-again choice, no segment). */
export const NONE_KEY = '';

/** The open task with the earliest due date; tasks without a date come last; equal dates by id. Null when none. */
export function pickNextStep<Task extends Pick<BoardTask, 'id' | 'due_date'>>(tasks: readonly Task[]): Task | null {
  let best: Task | null = null;
  for (const task of tasks) {
    if (best === null) { best = task; continue; }
    const a = task.due_date;
    const b = best.due_date;
    const earlier = a !== null && (b === null || a < b || (a === b && task.id < best.id));
    const sameUndated = a === null && b === null && task.id < best.id;
    if (earlier || sameUndated) best = task;
  }
  return best;
}

/** How many outbound activities a company has, and when the latest one happened (null when none). */
export function lastTouch(activities: readonly { occurred_at: string }[]): { count: number; at: string | null } {
  let at: string | null = null;
  for (const activity of activities) if (at === null || activity.occurred_at > at) at = activity.occurred_at;
  return { count: activities.length, at };
}

/** The mandate as one label: the template codes, sorted, joined with " + " ("SH1 + SH3"). Empty when there is none. */
export function mandateLabel(codes: readonly string[]): string {
  return [...new Set(codes.map((code) => code.trim()).filter((code) => code !== ''))].sort((a, b) => a.localeCompare(b, 'en')).join(' + ');
}

/** The next step's date is before today and the company is not closed. `today` is YYYY-MM-DD. */
export function isNextStepOverdue(row: Pick<CompanyListRow, 'next_step' | 'board_status'>, today: string): boolean {
  const due = row.next_step?.due_date ?? null;
  return due !== null && due < today && !isClosedStatus(row.board_status);
}

export function filterRows(rows: readonly CompanyListRow[], filters: BoardFilters): CompanyListRow[] {
  const wanted = filters.search.trim().toLocaleLowerCase();
  return rows.filter((row) => {
    if (filters.hideClosed && isClosedStatus(row.board_status)) return false;
    if (filters.kind !== null && row.kind !== filters.kind) return false;
    if (filters.owner.kind === 'none' && row.owner_id !== null) return false;
    if (filters.owner.kind === 'person' && row.owner_id !== filters.owner.id) return false;
    if (wanted === '') return true;
    return [row.name, row.main_contact?.full_name, row.industry, row.next_step?.description]
      .some((text) => (text ?? '').toLocaleLowerCase().includes(wanted));
  });
}

/** What the board needs to know about people: their names, in the order the owner groups take. */
export interface BoardPeople {
  /** Profile ids by name. */
  order: readonly string[];
  name: (id: string) => string;
}

/** The value a row is sorted by in a column: a number or a text, or null when the cell is empty. */
function sortValue(row: CompanyListRow, key: SortKey, people: BoardPeople): string | number | null {
  const text = (value: string | null | undefined) => (value === null || value === undefined || value.trim() === '' ? null : value);
  switch (key) {
    case 'name': return text(row.name);
    case 'status': return BOARD_STATUSES.indexOf(row.board_status);
    case 'owner': return row.owner_id === null ? null : people.name(row.owner_id);
    case 'contact': return text(row.main_contact?.full_name);
    case 'last_touch': return row.last_touch_at;
    case 'next_step': return text(row.next_step?.description);
    case 'next_date': return row.next_step?.due_date ?? null;
    case 'mandate': return text(mandateLabel(row.search_template_codes));
    case 'reapproach': return row.reapproach === null ? null : REAPPROACH.indexOf(row.reapproach);
    case 'segment': return text(row.industry);
  }
}

/** Sorted by one column; empty cells last in both directions; ties by name. */
export function sortRows(rows: readonly CompanyListRow[], sort: BoardSort, people: BoardPeople, language: string): CompanyListRow[] {
  const direction = sort.direction === 'asc' ? 1 : -1;
  const byName = (a: CompanyListRow, b: CompanyListRow) => a.name.localeCompare(b.name, language) || a.id - b.id;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key, people);
    const y = sortValue(b, sort.key, people);
    if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), language);
    return order === 0 ? byName(a, b) : direction * order;
  });
}

export interface BoardGroup {
  /** Stable within one grouping: a status, a profile id, the joined codes, a reapproach value, a segment, or NONE_KEY. */
  key: string;
  rows: CompanyListRow[];
}

function groupKey(row: CompanyListRow, by: GroupBy): string {
  switch (by) {
    case 'status': return row.board_status;
    case 'owner': return row.owner_id ?? NONE_KEY;
    case 'mandate': return mandateLabel(row.search_template_codes);
    case 'reapproach': return row.reapproach ?? NONE_KEY;
    case 'segment': return row.industry.trim();
  }
}

/**
 * The groups of the board, in a fixed order: statuses in the order of the work, owners by name, approach-again in its
 * order, mandates and segments alphabetically; the "none" group last. Empty groups are left out. Rows keep their order.
 */
export function groupRows(rows: readonly CompanyListRow[], by: GroupBy, people: BoardPeople, language: string): BoardGroup[] {
  const groups = new Map<string, CompanyListRow[]>();
  for (const row of rows) {
    const key = groupKey(row, by);
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  const fixed: readonly string[] | null = by === 'status' ? BOARD_STATUSES : by === 'owner' ? people.order : by === 'reapproach' ? REAPPROACH : null;
  const rank = (key: string) => {
    if (key === NONE_KEY) return Number.MAX_SAFE_INTEGER;
    if (fixed === null) return 0;
    const index = fixed.indexOf(key);
    return index === -1 ? fixed.length : index;
  };
  return [...groups].map(([key, list]) => ({ key, rows: list }))
    .sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key, language));
}

/** How many rows have each value, for a distribution bar: [value, count] in the order given, zero counts left out. */
export function distribution<Value extends string>(rows: readonly CompanyListRow[], valueOf: (row: CompanyListRow) => Value, order: readonly Value[]): [Value, number][] {
  const counts = new Map<Value, number>();
  for (const row of rows) counts.set(valueOf(row), (counts.get(valueOf(row)) ?? 0) + 1);
  const known = order.filter((value) => counts.has(value)).map((value): [Value, number] => [value, counts.get(value) ?? 0]);
  const others = [...counts].filter(([value]) => !order.includes(value));
  return [...known, ...others];
}
