// One group of the companies board: a title that collapses and expands, with its count (and, collapsed, a
// distribution bar), then a fixed-layout table of its companies. The select box and the company name stay at the start
// edge while the table scrolls sideways. The column titles are shown once, over the first open group; a click on one
// sorts every group by it. On a phone the companies are cards instead (BoardCards).

import { useId } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from 'lucide-react';
import { BOARD_STATUSES } from '@ymt/domain';
import { shortDay, useI18n } from '@/shared/i18n/index.ts';
import { localDay } from '@/shared/lib/days.ts';
import { Badge, Checkbox, PHONE_QUERY, useMediaQuery } from '@/shared/ui/index.ts';
import { FundBadge } from '@/features/leads/components/CompanyKind.tsx';
import type { CompanyListRow, MandateOption } from '../types.ts';
import { BoardCards } from './BoardCards.tsx';
import {
  DateField, DistributionBar, MandateCell, NextStepCell, OwnerCell, ReapproachCell, SegmentCell, StatusCell, statusParts, type EditRow,
} from './cells.tsx';
import { columnLabel, personFill } from './display.ts';
import { hasSavedNextStep } from './edits.ts';
import { NONE_KEY, distribution, isNextStepOverdue, type BoardGroup, type BoardPeople, type BoardSort, type GroupBy, type SortKey } from './model.ts';

/**
 * The columns after the select box, with their widths in pixels. The work columns come first (company to approach
 * again, 1001px with the select box), so they fit beside the sidebar on a 1440px screen; the reference columns follow.
 */
export const BOARD_COLUMNS: readonly { key: SortKey; width: number }[] = [
  { key: 'name', width: 210 }, { key: 'status', width: 150 }, { key: 'owner', width: 130 }, { key: 'next_step', width: 240 },
  { key: 'next_date', width: 105 }, { key: 'reapproach', width: 130 }, { key: 'contact', width: 160 }, { key: 'last_touch', width: 90 },
  { key: 'mandate', width: 100 }, { key: 'segment', width: 150 },
];
export const SELECT_WIDTH = 36;
const TABLE_WIDTH = SELECT_WIDTH + BOARD_COLUMNS.reduce((sum, column) => sum + column.width, 0);

const CELL = 'h-11 border-b border-line bg-surface p-0 align-middle group-hover:bg-sunken';
const SELECTED_CELL = 'h-11 border-b border-line bg-selected p-0 align-middle';
const HEAD = 'h-8 border-b border-line bg-surface p-0 text-start align-middle';
const STICKY_SELECT = 'sticky start-0 z-[2]';
const STICKY_NAME = 'sticky start-9 z-[2] shadow-[inset_-1px_0_0_var(--line)] rtl:shadow-[inset_1px_0_0_var(--line)]';

interface BoardGroupProps {
  groupBy: GroupBy;
  group: BoardGroup;
  label: string;
  color: string;
  collapsed: boolean;
  onToggle: () => void;
  sort: BoardSort;
  onSort: (key: SortKey) => void;
  selected: ReadonlySet<number>;
  onSelect: (ids: readonly number[], on: boolean) => void;
  openId: number | null;
  onOpen: (id: number) => void;
  /** The column titles are shown over this group; the others keep them for screen readers only. */
  titled: boolean;
  people: BoardPeople;
  mandates: readonly MandateOption[];
  onEdit: EditRow;
  /** YYYY-MM-DD */
  today: string;
}

export function BoardGroupSection(props: BoardGroupProps) {
  const { groupBy, group, label, color, collapsed, onToggle, people, selected, onSelect } = props;
  const { t } = useI18n();
  const tableId = useId();
  const phone = useMediaQuery(PHONE_QUERY);
  const count = group.rows.length;
  const ids = group.rows.map((row) => row.id);
  const chosen = ids.filter((id) => selected.has(id)).length;
  const all = chosen > 0 && chosen === ids.length;
  const Chevron = collapsed ? ChevronRight : ChevronDown;
  // Collapsed, a group shows how it is spread: over owners when grouped by status, else over statuses.
  const spread = groupBy === 'status'
    ? <DistributionBar field={t('companies.board.column.owner')} parts={ownerParts(group.rows, people, t('companies.board.unassigned'))} />
    : <DistributionBar field={t('companies.board.column.status')} parts={statusParts(t, distribution(group.rows, (row) => row.board_status, BOARD_STATUSES))} />;

  return (
    <section className="mb-6 md:w-max">
      <div
        className={`sticky start-0 flex w-max items-center gap-2 pb-1.5 ${collapsed ? 'min-w-[min(520px,calc(100vw-2rem))] rounded-tile border border-line bg-surface px-2.5 py-2' : 'px-1'}`}
      >
        {!collapsed && !phone && (
          <Checkbox
            className="ms-2"
            aria-label={t('companies.board.selectGroup', { group: label })}
            checked={all}
            ref={(node) => { if (node) node.indeterminate = chosen > 0 && !all; }}
            onChange={(event) => onSelect(ids, event.target.checked)}
          />
        )}
        <h2 className="text-lg font-semibold">
          <button
            type="button"
            aria-expanded={!collapsed}
            aria-controls={collapsed ? undefined : tableId}
            onClick={onToggle}
            className="flex items-center gap-1.5 rounded-control px-1 text-fg hover:bg-hover"
          >
            <Chevron aria-hidden="true" size={16} className={`text-subtle ${collapsed ? 'rtl:rotate-180' : ''}`} />
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
            <bdi>{label}</bdi>
          </button>
        </h2>
        <span className="tabular text-sm text-subtle"><span aria-hidden="true">{count}</span><span className="sr-only">{count === 1 ? t('companies.board.groupCountOne') : t('companies.board.groupCount', { count })}</span></span>
        {collapsed && <span className="ms-auto w-40">{spread}</span>}
      </div>
      {!collapsed && (phone
        ? <BoardCards id={tableId} label={label} rows={group.rows} openId={props.openId} onOpen={props.onOpen} people={people} onEdit={props.onEdit} today={props.today} />
        : <GroupTable {...props} tableId={tableId} />)}
    </section>
  );
}

function ownerParts(rows: readonly CompanyListRow[], people: BoardPeople, unassigned: string) {
  return distribution(rows, (row) => row.owner_id ?? NONE_KEY, [...people.order, NONE_KEY]).map(([id, count]) => ({
    label: id === NONE_KEY ? unassigned : people.name(id), count, fill: personFill(people.order, id === NONE_KEY ? null : id),
  }));
}

function GroupTable({
  group, label, sort, onSort, selected, onSelect, openId, onOpen, titled, people, mandates, onEdit, today, tableId,
}: BoardGroupProps & { tableId: string }) {
  const { t } = useI18n();
  return (
    <table
      id={tableId}
      className="table-fixed border-separate border-spacing-0 text-sm"
      style={{ width: TABLE_WIDTH }}
    >
      <caption className="sr-only">
        {group.rows.length === 1 ? t('companies.board.captionOne', { group: label }) : t('companies.board.caption', { group: label, count: group.rows.length })}
      </caption>
      <colgroup>
        <col style={{ width: SELECT_WIDTH }} />
        {BOARD_COLUMNS.map((column) => <col key={column.key} style={{ width: column.width }} />)}
      </colgroup>
      <thead>
        <tr>
          <td className={titled ? `${HEAD} ${STICKY_SELECT}` : 'h-0 p-0'} />
          {BOARD_COLUMNS.map((column) => {
            const sorted = sort.key === column.key;
            const Arrow = sort.direction === 'asc' ? ArrowUp : ArrowDown;
            return (
              <th
                key={column.key}
                scope="col"
                aria-sort={sorted ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
                className={titled ? `${HEAD} ${column.key === 'name' ? STICKY_NAME : ''}` : 'relative h-0 p-0'}
              >
                {!titled ? <span className="sr-only">{columnLabel(t, column.key)}</span> : <button
                  type="button"
                  onClick={() => onSort(column.key)}
                  className={`flex h-8 w-full items-center gap-1 px-2 text-xs hover:bg-hover focus-visible:outline-offset-[-2px] ${
                    sorted ? 'font-bold text-primary' : 'font-medium text-muted'}`}
                >
                  <span className="truncate">{columnLabel(t, column.key)}</span>
                  {sorted && <Arrow aria-hidden="true" size={13} className="shrink-0" />}
                </button>}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {group.rows.map((row) => (
          <BoardRow key={row.id} row={row} selected={selected.has(row.id)} open={openId === row.id} onSelect={onSelect} onOpen={onOpen}
            people={people} mandates={mandates} onEdit={onEdit} today={today} />
        ))}
      </tbody>
    </table>
  );
}

interface BoardRowProps {
  row: CompanyListRow;
  selected: boolean;
  open: boolean;
  onSelect: (ids: readonly number[], on: boolean) => void;
  onOpen: (id: number) => void;
  people: BoardPeople;
  mandates: readonly MandateOption[];
  onEdit: EditRow;
  today: string;
}

function BoardRow({ row, selected, open, onSelect, onOpen, people, mandates, onEdit, today }: BoardRowProps) {
  const { t, language } = useI18n();
  const cell = selected || open ? SELECTED_CELL : CELL;
  const overdue = isNextStepOverdue(row, today);
  const contact = row.main_contact;
  return (
    <tr className="group" data-company={row.id}>
      <td className={`${cell} ${STICKY_SELECT} text-center`}>
        <Checkbox aria-label={t('companies.board.selectRow', { name: row.name })} checked={selected} onChange={(event) => onSelect([row.id], event.target.checked)} />
      </td>
      <td className={`${cell} ${STICKY_NAME}`}>
        <div className="flex h-10 min-w-0 items-center gap-1.5 px-2">
          <button
            type="button"
            data-focus-key={`open-${row.id}`}
            onClick={() => onOpen(row.id)}
            title={row.name}
            dir="auto"
            className="min-w-0 truncate font-semibold text-fg hover:underline"
          >
            {row.name}
          </button>
          <FundBadge kind={row.kind} />
          {row.is_client && <Badge tone="success">{t('companies.client')}</Badge>}
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => onOpen(row.id)}
            className="ms-auto shrink-0 rounded-xs border border-primary-line bg-surface px-1.5 text-2xs leading-5 text-link opacity-0 transition-opacity transition-ui group-hover:opacity-100"
          >
            {t('companies.board.open')}
          </button>
        </div>
      </td>
      <td className={`${cell} px-1.5`}><StatusCell row={row} onEdit={onEdit} /></td>
      <td className={cell}><OwnerCell row={row} people={people} onEdit={onEdit} /></td>
      <td className={`${cell} px-1`}><NextStepCell row={row} onEdit={onEdit} /></td>
      <td className={`${cell} px-1`}>
        <DateField
          value={row.next_step?.due_date ?? null}
          label={t('companies.board.cellOf', { field: t('companies.board.column.nextDate'), name: row.name })}
          overdue={overdue}
          disabled={!hasSavedNextStep(row)}
          hint={row.next_step === null ? t('companies.board.nextDateNeedsStep') : undefined}
          onSave={(date) => { void onEdit(row.id, { kind: 'nextDate', date }); }}
        />
      </td>
      <td className={`${cell} px-1.5`}>
        <ReapproachCell row={row} onEdit={onEdit} />
      </td>
      <td className={`${cell} px-2`}>
        {contact === null ? <span className="text-subtle">—</span> : (
          <span className="flex min-w-0 flex-col leading-4">
            <span dir="auto" className="truncate font-medium text-fg" title={contact.full_name}>{contact.full_name}</span>
            {contact.job_title && <span dir="auto" className="truncate text-2xs text-subtle" title={contact.job_title}>{contact.job_title}</span>}
          </span>
        )}
      </td>
      <td className={`${cell} px-2 text-center text-muted tabular`}>
        {row.last_touch_at === null ? <span className="text-subtle">—</span> : <time dateTime={row.last_touch_at}>{shortDay(localDay(row.last_touch_at), language)}</time>}
      </td>
      <td className={cell}><MandateCell row={row} mandates={mandates} onEdit={onEdit} /></td>
      <td className={`${cell} px-1`}><SegmentCell row={row} onEdit={onEdit} /></td>
    </tr>
  );
}
