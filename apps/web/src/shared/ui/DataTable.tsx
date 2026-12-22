// Dense data table for the list screens: sticky header, 44px rows that never wrap, sortable headers, optional
// collapsible group rows, a whole-row click target with keyboard row navigation, and row actions that appear on
// hover or focus. On a phone only priority-1 columns show and a row is two lines high.
// It is full-bleed: put it straight into the content sheet, not inside a padded card.

import { useState, type Key, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { useMediaQuery } from './hooks.ts';
import { EmptyState, ErrorBox, Skeleton } from './Feedback.tsx';

export interface DataColumn<Row> {
  key: string;
  label: ReactNode;
  /** Without `render`, the cell shows the row's value under `key`. */
  render?: (row: Row) => ReactNode;
  /** End-aligned, tabular figures. */
  numeric?: boolean;
  /** The header becomes a button that asks the owner to sort by this column. */
  sortable?: boolean;
  /** 1 (default) shows everywhere; 2 and 3 are hidden on a phone. */
  priority?: 1 | 2 | 3;
  /** CSS width ("160px", "22%"). Columns without one share what is left. */
  width?: string;
}

export interface DataSort {
  key: string;
  direction: 'asc' | 'desc';
}

interface DataTableProps<Row> {
  caption: string;
  columns: readonly DataColumn<Row>[];
  rows: readonly Row[];
  /** A field name holding a unique value, or a function. Default: the `id` field. */
  rowKey?: (keyof Row & string) | ((row: Row) => Key);
  /** The current order. Sorting itself is the owner's: the table only reports the request. */
  sort?: DataSort;
  onSort?: (key: string) => void;
  /** Rows with the same answer sit under one group row, in order of first appearance. */
  groupBy?: (row: Row) => string;
  groupLabel?: (group: string, rows: readonly Row[]) => ReactNode;
  selectedKey?: Key | null;
  /** Makes rows clickable and focusable: Enter opens, arrows or J / K move between rows. */
  onRowClick?: (row: Row) => void;
  /** Small buttons at the end of the row, shown on hover or focus. Needs `actionsLabel`. */
  rowActions?: (row: Row) => ReactNode;
  /** Header of the actions column, for screen readers. */
  actionsLabel?: string;
  /** Shown instead of the table when there are no rows; a string becomes an EmptyState. */
  empty?: ReactNode;
  /** First load: skeleton rows instead of data. */
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

const SKELETON_ROWS = 8;
const SKELETON_WIDTHS = ['w-9/12', 'w-6/12', 'w-10/12', 'w-7/12'] as const;
const EDGE_PADDING = 'px-3 first:ps-3 last:pe-3 md:first:ps-5 md:last:pe-5';

function plainCell<Row>(row: Row, key: string): ReactNode {
  const value: unknown = (row as Record<string, unknown>)[key];
  if (value === null || value === undefined) return null;
  return typeof value === 'string' || typeof value === 'number' ? value : String(value);
}

function keyOf<Row>(row: Row, rowKey: DataTableProps<Row>['rowKey']): Key {
  if (typeof rowKey === 'function') return rowKey(row);
  const value: unknown = (row as Record<string, unknown>)[rowKey ?? 'id'];
  if (typeof value === 'string' || typeof value === 'number') return value;
  throw new Error(`DataTable row has no usable key in "${rowKey ?? 'id'}"`);
}

/** A phone: below the width where the sidebar shows (the `md` breakpoint). */
export const PHONE_QUERY = '(max-width: 767px)';

export function DataTable<Row>({
  caption, columns: allColumns, rows, rowKey, sort, onSort, groupBy, groupLabel, selectedKey, onRowClick, rowActions: allRowActions, actionsLabel, empty,
  loading = false, error, onRetry,
}: DataTableProps<Row>) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [focusedKey, setFocusedKey] = useState<Key | null>(null);
  const phone = useMediaQuery(PHONE_QUERY);

  if (error) return <div className="p-4 md:p-5"><ErrorBox message={error} onRetry={onRetry} /></div>;
  if (!loading && rows.length === 0) return typeof empty === 'string' ? <EmptyState title={empty} /> : (empty ?? null);

  // On a phone the lesser columns and the row actions are left out of the table itself (not hidden by CSS): a hidden
  // column would still count for the group rows that span the table, and squeeze the ones that show.
  const columns = phone ? allColumns.filter((column) => (column.priority ?? 1) === 1) : allColumns;
  const rowActions = phone ? undefined : allRowActions;
  const columnCount = columns.length + (rowActions ? 1 : 0);
  const groups: { name: string | null; rows: Row[] }[] = [];
  if (groupBy) {
    const byName = new Map<string, Row[]>();
    for (const row of rows) {
      const name = groupBy(row);
      const list = byName.get(name);
      if (list) list.push(row);
      else {
        const created = [row];
        byName.set(name, created);
        groups.push({ name, rows: created });
      }
    }
  } else {
    groups.push({ name: null, rows: [...rows] });
  }

  // One row holds the tab stop: the one last focused, else the selected one, else the first.
  const visibleRows = groups.flatMap((group) => (group.name !== null && collapsed.has(group.name) ? [] : group.rows));
  const visibleKeys = visibleRows.map((row) => keyOf(row, rowKey));
  const tabStop = [focusedKey, selectedKey].find((key) => key !== null && key !== undefined && visibleKeys.includes(key)) ?? visibleKeys[0];

  function toggleGroup(name: string) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  function onRowKeyDown(event: KeyboardEvent<HTMLTableRowElement>, row: Row) {
    // Keys pressed inside a button or link of the row belong to that control.
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'enter') {
      event.preventDefault();
      onRowClick?.(row);
      return;
    }
    const step = key === 'arrowdown' || key === 'j' ? 1 : key === 'arrowup' || key === 'k' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const rowElements = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLTableRowElement>('tr[data-row]') ?? []);
    rowElements[rowElements.indexOf(event.currentTarget) + step]?.focus();
  }

  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-sm" aria-busy={loading ? 'true' : undefined}>
      <caption className="sr-only">{caption}</caption>
      <colgroup>
        {columns.map((column) => <col key={column.key} style={column.width ? { width: column.width } : undefined} />)}
        {rowActions && <col className="w-24" />}
      </colgroup>
      <thead>
        <tr>
          {columns.map((column) => {
            const sorted = sort?.key === column.key ? sort.direction : undefined;
            const SortIcon = sorted === 'desc' ? ArrowDown : ArrowUp;
            return (
              <th
                key={column.key}
                scope="col"
                aria-sort={column.sortable ? (sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none') : undefined}
                className={`z-[2] h-[34px] whitespace-nowrap border-b border-line bg-surface text-xs font-medium text-subtle md:sticky md:top-0 ${EDGE_PADDING} ${column.numeric ? 'text-end' : 'text-start'}`}
              >
                {column.sortable ? (
                  <button type="button" onClick={() => onSort?.(column.key)} className={`inline-flex items-center gap-1 font-medium hover:text-fg ${sorted ? 'text-fg' : ''}`}>
                    {column.label}
                    <SortIcon aria-hidden="true" size={12} className={sorted ? '' : 'opacity-0'} />
                  </button>
                ) : column.label}
              </th>
            );
          })}
          {rowActions && (
            <th scope="col" className={`z-[2] h-[34px] border-b border-line bg-surface md:sticky md:top-0 ${EDGE_PADDING}`}>
              <span className="sr-only">{actionsLabel}</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {loading && Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <tr key={index} data-skeleton>
            <td colSpan={columnCount} className={`h-14 border-b border-line md:h-11 ${EDGE_PADDING}`}>
              {index === 0 && <span role="status" className="sr-only">{t('common.loading')}</span>}
              <Skeleton className={`h-3 ${SKELETON_WIDTHS[index % SKELETON_WIDTHS.length]}`} />
            </td>
          </tr>
        ))}
        {!loading && groups.map((group) => {
          const isCollapsed = group.name !== null && collapsed.has(group.name);
          return [
            group.name !== null && (
              <tr key={`group-${group.name}`} data-group={group.name}>
                <th colSpan={columnCount} scope="colgroup" className={`z-[1] h-[34px] border-b border-line bg-sunken text-start text-xs font-semibold text-muted md:sticky md:top-[34px] ${EDGE_PADDING}`}>
                  <button type="button" aria-expanded={!isCollapsed} onClick={() => toggleGroup(group.name ?? '')} className="inline-flex items-center gap-1.5 font-semibold hover:text-fg">
                    <ChevronDown aria-hidden="true" size={14} className={`transition-transform transition-ui ${isCollapsed ? '-rotate-90 rtl:rotate-90' : ''}`} />
                    {groupLabel ? groupLabel(group.name, group.rows) : group.name}
                  </button>
                </th>
              </tr>
            ),
            ...(isCollapsed ? [] : group.rows.map((row) => {
              const key = keyOf(row, rowKey);
              const selected = selectedKey !== undefined && selectedKey !== null && key === selectedKey;
              return (
                // The row is the click target of its record; Enter does the same from the keyboard.
                <tr
                  key={key}
                  data-row
                  aria-selected={selected ? 'true' : undefined}
                  // Rows are one tab stop (roving); arrows and J / K move between them.
                  tabIndex={onRowClick ? (key === tabStop ? 0 : -1) : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={onRowClick ? (event) => onRowKeyDown(event, row) : undefined}
                  onFocus={onRowClick ? (event) => { if (event.target === event.currentTarget) setFocusedKey(key); } : undefined}
                  className={`group transition-colors duration-[var(--dur-instant)] focus-visible:outline-offset-[-2px] ${onRowClick ? 'cursor-pointer' : ''} ${
                    selected ? 'bg-selected shadow-[inset_2px_0_0_var(--primary)] rtl:shadow-[inset_-2px_0_0_var(--primary)]' : 'hover:bg-sunken'
                  }`}
                >
                  {columns.map((column) => {
                    const content = column.render ? column.render(row) : plainCell(row, column.key);
                    const text = typeof content === 'string' || typeof content === 'number';
                    return (
                      <td
                        key={column.key}
                        title={typeof content === 'string' ? content : undefined}
                        className={`h-14 truncate border-b border-line py-1.5 align-middle md:h-11 ${EDGE_PADDING} ${column.numeric ? 'tabular text-end' : ''}`}
                      >
                        {text ? <bdi>{content}</bdi> : (content ?? '—')}
                      </td>
                    );
                  })}
                  {rowActions && (
                    <td className={`h-14 border-b border-line py-1.5 align-middle md:h-11 ${EDGE_PADDING}`}>
                      <div className="flex justify-end gap-1 opacity-0 transition-opacity transition-ui group-focus-within:opacity-100 group-hover:opacity-100">{rowActions(row)}</div>
                    </td>
                  )}
                </tr>
              );
            })),
          ];
        })}
      </tbody>
    </table>
  );
}
