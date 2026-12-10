// Simple read-only table (Settings, small lists inside a card). Lists of records use DataTable.
// Accessible data table: caption (visually hidden), scoped headers, bidi-isolated text cells.
// The scroll box is `relative` so visually hidden labels stay inside it (otherwise they widen the whole page on
// phones), and it is a focusable, labelled region so keyboard users can scroll wide tables (WCAG 2.1.1).

import type { Key, ReactNode } from 'react';
import { EmptyState } from './Feedback.tsx';

export interface Column<Row> {
  key: string;
  label: ReactNode;
  /** Without `render`, the cell shows the row's value under `key`. */
  render?: (row: Row) => ReactNode;
  numeric?: boolean;
}

interface TableProps<Row> {
  caption: string;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  /** A field name holding a unique value, or a function. Default: the `id` field. */
  rowKey?: (keyof Row & string) | ((row: Row) => Key);
  /** Shown instead of the table when there are no rows; a string becomes an EmptyState. */
  empty?: ReactNode;
}

function plainCell<Row>(row: Row, key: string): ReactNode {
  const value: unknown = (row as Record<string, unknown>)[key];
  if (value === null || value === undefined) return null;
  return typeof value === 'string' || typeof value === 'number' ? value : String(value);
}

function keyOf<Row>(row: Row, rowKey: TableProps<Row>['rowKey']): Key {
  if (typeof rowKey === 'function') return rowKey(row);
  const value: unknown = (row as Record<string, unknown>)[rowKey ?? 'id'];
  if (typeof value === 'string' || typeof value === 'number') return value;
  throw new Error(`Table row has no usable key in "${rowKey ?? 'id'}"`);
}

export function Table<Row>({ caption, columns, rows, rowKey, empty }: TableProps<Row>) {
  if (rows.length === 0) return typeof empty === 'string' ? <EmptyState title={empty} /> : (empty ?? null);
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be reachable by keyboard
    <div className="relative -mx-4 overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
      <table className="min-w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line">
            {columns.map((column) => (
              <th key={column.key} scope="col" className="h-[34px] whitespace-nowrap px-4 text-start text-xs font-medium text-subtle">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={keyOf(row, rowKey)} className="border-b border-line transition-colors transition-ui last:border-0 hover:bg-sunken">
              {columns.map((column) => {
                const content = column.render ? column.render(row) : plainCell(row, column.key);
                return (
                  <td key={column.key} className={`px-4 py-2.5 align-top ${column.numeric ? 'tabular' : ''}`}>
                    {typeof content === 'string' ? <bdi>{content}</bdi> : (content ?? '—')}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
