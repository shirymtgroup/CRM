// The companies of one board group on a phone: a card for each, with what a person looks for there (name, status, next
// step and its date, owner). The status is changed on the card; a tap anywhere else opens the company, where every
// other field is. Selecting several companies and sorting by a column are left to the wide screen.

import { CircleAlert } from 'lucide-react';
import { shortDay, useI18n } from '@/shared/i18n/index.ts';
import { Avatar, Badge } from '@/shared/ui/index.ts';
import { FundBadge } from '@/features/leads/components/CompanyKind.tsx';
import type { CompanyListRow } from '../types.ts';
import { StatusCell, type EditRow } from './cells.tsx';
import { isNextStepOverdue, type BoardPeople } from './model.ts';

interface BoardCardsProps {
  id: string;
  /** The group's title: names the list. */
  label: string;
  rows: readonly CompanyListRow[];
  openId: number | null;
  onOpen: (id: number) => void;
  people: BoardPeople;
  onEdit: EditRow;
  /** YYYY-MM-DD */
  today: string;
}

export function BoardCards({ id, label, rows, openId, onOpen, people, onEdit, today }: BoardCardsProps) {
  return (
    <ul id={id} aria-label={label} className="flex flex-col gap-2">
      {rows.map((row) => <BoardCard key={row.id} row={row} open={openId === row.id} onOpen={onOpen} people={people} onEdit={onEdit} today={today} />)}
    </ul>
  );
}

interface BoardCardProps extends Pick<BoardCardsProps, 'onOpen' | 'people' | 'onEdit' | 'today'> {
  row: CompanyListRow;
  open: boolean;
}

function BoardCard({ row, open, onOpen, people, onEdit, today }: BoardCardProps) {
  const { t, language } = useI18n();
  const owner = row.owner_id === null ? null : people.name(row.owner_id);
  const step = row.next_step;
  const overdue = isNextStepOverdue(row, today);
  return (
    <li data-company={row.id} className={`relative rounded-card border border-line p-3 ${open ? 'bg-selected' : 'bg-surface'}`}>
      <div className="flex min-h-6 items-center gap-1.5">
        {/* The button's own area covers the card; the status button lies above it. */}
        <button
          type="button"
          data-focus-key={`open-${row.id}`}
          onClick={() => onOpen(row.id)}
          dir="auto"
          className="min-w-0 truncate text-md font-semibold text-fg after:absolute after:inset-0 after:rounded-card"
        >
          {row.name}
        </button>
        <FundBadge kind={row.kind} />
        {row.is_client && <Badge tone="success">{t('companies.client')}</Badge>}
        {owner !== null && (
          <span className="ms-auto shrink-0"><span className="sr-only">{t('companies.board.cell', { field: t('companies.board.column.owner'), value: owner })}</span><Avatar name={owner} /></span>
        )}
      </div>
      {step && (
        <div className="mt-1 flex items-start gap-2 text-sm text-muted">
          <span dir="auto" className="line-clamp-2 min-w-0 flex-1 [overflow-wrap:anywhere]">{step.description}</span>
          {step.due_date !== null && (
            <span className={`tabular flex shrink-0 items-center gap-1 ${overdue ? 'font-semibold text-danger-fg' : ''}`}>
              {overdue && <><CircleAlert aria-hidden="true" size={14} /><span className="sr-only">{t('companies.board.overdue')}</span></>}
              <time dateTime={step.due_date}>{shortDay(step.due_date, language)}</time>
            </span>
          )}
        </div>
      )}
      <div className="relative z-[1] mt-2 w-fit max-w-full"><StatusCell row={row} onEdit={onEdit} /></div>
    </li>
  );
}
