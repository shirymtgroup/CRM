// Where every open lead stands, for the daily work and the weekly meeting: a count for each status and for what is
// missing, and under them one list with the leads of the count that is chosen.

import { useState, type ReactNode } from 'react';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { useFlowText } from '@/features/flow/components/flowText.ts';
import { useI18n } from '@/shared/i18n/index.ts';
import { Button, DataTable, type DataColumn } from '@/shared/ui/index.ts';
import { boardStatusColor, boardStatusLabel } from '../boardStatus.ts';
import { DueDate } from './FlowTable.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { isNotLogged, type FlowGap, type Overview, type OverviewChoice, type OverviewCount, type OpenStatus } from './flowOverview.ts';

/** How many companies, and how many funds, the list shows before it is asked for all. */
const SHORT_LIST = 8;

interface FlowOverviewProps {
  overview: Overview;
  choice: OverviewChoice;
  /** The leads of the choice, in order. */
  cards: readonly LeadFlowBoardCard[];
  today: string;
  /** Null goes back to the statuses. */
  onChoose: (choice: OverviewChoice | null) => void;
  selectedId: number | null;
  onOpen: (card: LeadFlowBoardCard) => void;
  empty: ReactNode;
}

function StatusCount({ row, chosen, onChoose }: { row: OverviewCount<OpenStatus>; chosen: boolean; onChoose: () => void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onChoose}
      className={`flex min-w-0 flex-col items-start gap-0.5 border-t-4 p-3 text-start transition-colors transition-ui focus-visible:outline-offset-[-2px] ${chosen ? 'bg-selected' : 'bg-surface hover:bg-sunken'}`}
      style={{ borderTopColor: boardStatusColor(row.key) }}
    >
      <span className={`text-sm xl:min-h-10 ${chosen ? 'font-semibold text-fg' : 'text-muted'}`}>{boardStatusLabel(t, row.key)}</span>
      <b className="tabular text-2xl font-semibold text-fg">{row.cards.length}</b>
      {row.owners.length > 1 && (
        <span className="flex flex-wrap gap-x-2.5 text-xs text-subtle">
          {row.owners.map((owner) => (
            <span key={owner.name} className="whitespace-nowrap"><bdi>{owner.name ?? t('flow.owner.none')}</bdi> <span className="tabular">{owner.count}</span></span>
          ))}
        </span>
      )}
    </button>
  );
}

function GapCount({ row, chosen, onChoose }: { row: OverviewCount<FlowGap>; chosen: boolean; onChoose: () => void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onChoose}
      className={`min-h-10 rounded-full px-3.5 text-sm text-signal-fg ring-inset transition-colors transition-ui md:min-h-8 ${chosen ? 'bg-signal-soft font-semibold ring-2 ring-signal-fg' : 'bg-signal-soft ring-1 ring-signal-line hover:ring-signal-fg'}`}
    >
      <b className="tabular font-semibold">{row.cards.length}</b> {t(`flow.gap.${row.key}`)}
    </button>
  );
}

function LeadList({ choice, cards, today, selectedId, onOpen }: Pick<FlowOverviewProps, 'choice' | 'cards' | 'today' | 'selectedId' | 'onOpen'>) {
  const { t } = useI18n();
  const text = useFlowText();
  const [askedForAll, setAskedForAll] = useState(false);
  const kinds = { company: cards.filter((card) => card.company_kind !== 'fund'), fund: cards.filter((card) => card.company_kind === 'fund') };
  const short = [...kinds.company.slice(0, SHORT_LIST), ...kinds.fund.slice(0, SHORT_LIST)];
  // J and K can move the quick view to a lead the short list leaves out.
  const all = askedForAll || (selectedId !== null && !short.some((card) => card.id === selectedId));

  const lastActivity = (card: LeadFlowBoardCard) => {
    if (isNotLogged(card)) return <span className="text-signal-fg">{t('flow.overview.notLogged')}</span>;
    return <span className="text-subtle">{text.lastActivity(card) ?? '—'}</span>;
  };

  const columns: DataColumn<LeadFlowBoardCard>[] = [
    { key: 'company', label: t('flow.col.company'), render: (card) => <bdi className="block truncate font-semibold text-fg">{card.company_name}</bdi> },
    // Under a status every row has it; what is missing cuts across the statuses.
    ...(choice.by === 'gap'
      ? [{ key: 'status', label: t('flow.col.status'), width: '17%', priority: 2, render: (card) => <StatusLabel status={card.board_status} /> } satisfies DataColumn<LeadFlowBoardCard>]
      : []),
    { key: 'contact', label: t('flow.col.contact'), width: '17%', priority: 2, render: (card) => card.contact?.full_name ?? null },
    { key: 'owner', label: t('flow.prop.owner'), width: '104px', render: (card) => card.owner_name ?? <span className="text-subtle">{t('flow.owner.none')}</span> },
    { key: 'last', label: t('flow.col.last'), width: '20%', priority: 2, render: lastActivity },
    {
      key: 'due',
      label: t('flow.col.nextDate'),
      width: '128px',
      render: (card) => (card.next_date === null ? <span className="text-subtle">{t('flow.overview.noDate')}</span> : <DueDate card={card} today={today} />),
    },
  ];

  return (
    <>
      <DataTable
        caption={choice.by === 'gap' ? t(`flow.gap.${choice.key}`) : boardStatusLabel(t, choice.key)}
        columns={columns}
        rows={all ? cards : short}
        groupBy={(card) => (card.company_kind === 'fund' ? 'fund' : 'company')}
        groupLabel={(group) => (
          <>
            {t(group === 'fund' ? 'companies.kind.funds' : 'companies.kind.companies')}
            <span className="tabular font-medium text-subtle">{kinds[group === 'fund' ? 'fund' : 'company'].length}</span>
          </>
        )}
        selectedKey={selectedId}
        onRowClick={onOpen}
        empty={<p className="px-4 py-6 text-sm text-subtle md:px-5">{t('flow.overview.none')}</p>}
      />
      {!all && short.length < cards.length && (
        <div className="p-3 md:px-4"><Button variant="ghost" onClick={() => setAskedForAll(true)}>{t('flow.overview.showAll', { count: cards.length })}</Button></div>
      )}
    </>
  );
}

export function FlowOverview({ overview, choice, cards, today, onChoose, selectedId, onOpen, empty }: FlowOverviewProps) {
  const { t } = useI18n();
  if (overview.total === 0) return empty;
  const isChosen = (by: OverviewChoice['by'], key: string) => choice.by === by && choice.key === key;

  return (
    <>
      <section aria-label={t('flow.overview.status')} className="flex flex-col gap-4 p-4 md:p-5">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-card bg-line ring-1 ring-line sm:grid-cols-4 xl:grid-cols-8">
          {overview.statuses.map((row) => (
            <StatusCount key={row.key} row={row} chosen={isChosen('status', row.key)} onChoose={() => onChoose({ by: 'status', key: row.key })} />
          ))}
        </div>
        {overview.gaps.length > 0 && (
          <div role="group" aria-label={t('flow.gap')} className="flex flex-wrap items-center gap-2">
            <span aria-hidden="true" className="text-sm text-subtle">{t('flow.gap')}:</span>
            {overview.gaps.map((row) => {
              const chosen = isChosen('gap', row.key);
              return <GapCount key={row.key} row={row} chosen={chosen} onChoose={() => onChoose(chosen ? null : { by: 'gap', key: row.key })} />;
            })}
          </div>
        )}
      </section>
      <section aria-labelledby="flow-overview-list" className="border-t border-line">
        <h2 id="flow-overview-list" className="flex items-center gap-2 px-4 py-3 text-md font-semibold text-fg md:px-5">
          {choice.by === 'gap' ? t(`flow.gap.${choice.key}`) : <StatusLabel status={choice.key} />}
          <span className="tabular text-sm font-normal text-subtle">{cards.length}</span>
        </h2>
        <LeadList key={`${choice.by}-${choice.key}`} choice={choice} cards={cards} today={today} selectedId={selectedId} onOpen={onOpen} />
      </section>
    </>
  );
}
