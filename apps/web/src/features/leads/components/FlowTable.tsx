// The Lead flow table: leads grouped by step, each row showing the one next step and its date.

import type { ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { Avatar, DataTable, useMediaQuery, type DataColumn } from '@/shared/ui/index.ts';
import { needsYou } from '@/features/flow/index.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { FundBadge } from './CompanyKind.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import type { FlowSort } from './flowFilters.ts';
import { ACTION_ICONS, FLOW_GROUPS, flowGroupOf, isOverdueCard, nextDayOf, useFlowText, type FlowGroup } from '@/features/flow/components/flowText.ts';

interface FlowTableProps {
  /** Already filtered and in order. */
  cards: readonly LeadFlowBoardCard[];
  today: string;
  sort: FlowSort;
  onSort: (key: FlowSort['key']) => void;
  selectedId: number | null;
  onOpen: (card: LeadFlowBoardCard) => void;
  empty: ReactNode;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

const LAST_ACTIVITY_FROM = '(min-width: 1100px)';

/** The date of the next step; red with the alert icon when it has passed. */
export function DueDate({ card, today }: { card: LeadFlowBoardCard; today: string }) {
  const { t } = useI18n();
  const text = useFlowText();
  const day = nextDayOf(card);
  if (day === null) return null;
  if (!isOverdueCard(card, today)) return <span className="tabular">{text.day(day)}</span>;
  return (
    <span className="tabular inline-flex items-center gap-1 font-medium text-danger-fg">
      <CircleAlert aria-hidden="true" size={13} />
      <span className="sr-only">{t('flow.overdue')}: </span>
      {text.day(day)}
    </span>
  );
}

export function FlowTable({ cards, today, sort, onSort, selectedId, onOpen, empty, loading, error, onRetry }: FlowTableProps) {
  const { t } = useI18n();
  const text = useFlowText();
  const showLast = useMediaQuery(LAST_ACTIVITY_FROM);
  // Amber tells the leads that wait for a person from the others; when every row does, it would tell nothing.
  const mixed = cards.some((card) => !needsYou(card));

  const columns: DataColumn<LeadFlowBoardCard>[] = [
    {
      key: 'company',
      label: t('flow.col.company'),
      sortable: true,
      render: (card) => (
        <span className="flex min-w-0 items-center gap-2.5">
          <Avatar name={card.company_name} shape="company" size={32} className="max-md:hidden" />
          <span className="min-w-0">
            <bdi className="block truncate font-semibold text-fg">{card.company_name}</bdi>
            <span className="flex min-w-0 items-center gap-1.5 text-xs text-subtle"><bdi className="truncate">{card.target_country}</bdi><FundBadge kind={card.company_kind} /></span>
          </span>
        </span>
      ),
    },
    { key: 'status', label: t('flow.col.status'), width: '150px', render: (card) => <StatusLabel status={card.board_status} /> },
    {
      key: 'next',
      label: t('flow.col.next'),
      render: (card) => {
        const Icon = ACTION_ICONS[card.flow.next.kind];
        return (
          <span className="block min-w-0">
            <span data-needs-you={needsYou(card) || undefined} className={`flex min-w-0 items-center gap-1.5 ${!needsYou(card) ? 'text-subtle' : mixed ? 'font-medium text-signal-fg' : 'font-medium text-fg'}`}>
              <Icon aria-hidden="true" size={15} className="shrink-0" />
              <span className="truncate">{text.actionLabel(card)}</span>
            </span>
            <span className="block text-xs text-subtle md:hidden"><DueDate card={card} today={today} /></span>
          </span>
        );
      },
    },
    { key: 'owner', label: t('flow.prop.owner'), width: '110px', priority: 2, render: (card) => card.owner_name ?? <span className="text-subtle">{t('flow.owner.none')}</span> },
    { key: 'due', label: t('flow.col.due'), sortable: true, width: '112px', priority: 2, render: (card) => <DueDate card={card} today={today} /> },
    { key: 'contact', label: t('flow.col.contact'), width: '18%', priority: 2, render: (card) => card.contact?.full_name ?? null },
    ...(showLast
      ? [{ key: 'last', label: t('flow.col.last'), width: '18%', priority: 3, render: (card) => <span className="text-subtle">{text.lastActivity(card) ?? '—'}</span> } satisfies DataColumn<LeadFlowBoardCard>]
      : []),
  ];

  return (
    <DataTable
      caption={t('flow.caption')}
      columns={columns}
      rows={cards}
      sort={sort}
      onSort={(key) => { if (key === 'due' || key === 'company') onSort(key); }}
      groupBy={flowGroupOf}
      groupLabel={(group, rows) => {
        const waiting = rows.filter(needsYou).length;
        return (
          <>
            {text.groupLabel(FLOW_GROUPS.find((item) => item === group) ?? ('review' satisfies FlowGroup))}
            <span className="tabular font-medium text-subtle">{rows.length}</span>
            {waiting > 0 && waiting < rows.length && <span className="font-medium text-signal-fg">· {t('flow.group.needYou', { count: waiting })}</span>}
          </>
        );
      }}
      selectedKey={selectedId}
      onRowClick={onOpen}
      empty={empty}
      loading={loading}
      error={error}
      onRetry={onRetry}
    />
  );
}
