// Where every open lead stands, for the weekly meeting: each company by name under its status, then what the leads are
// missing and what comes next. Every count opens the table with exactly the leads it counts.

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { BoardStatus } from '@ymt/domain';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { useFlowText } from '@/features/flow/components/flowText.ts';
import { localeOf, useI18n } from '@/shared/i18n/index.ts';
import { Section } from '@/shared/ui/index.ts';
import { DueDate } from './FlowTable.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { listHref, overviewOf, type OverviewRow } from './flowOverview.ts';

interface FlowOverviewProps {
  /** Already filtered. */
  cards: readonly LeadFlowBoardCard[];
  today: string;
  /** The address, whose filters the links keep. */
  params: URLSearchParams;
  empty: ReactNode;
}

interface RowsProps<Key extends string> {
  rows: readonly OverviewRow<Key>[];
  labelOf: (key: Key) => string;
  hrefOf: (key: Key) => string;
  /** The count that fills the bar. */
  max: number;
}

function Rows<Key extends string>({ rows, labelOf, hrefOf, max }: RowsProps<Key>) {
  const { t } = useI18n();
  const width = (count: number) => ({ width: `${(count / max) * 100}%` });
  return (
    <ul className="-mx-2">
      {rows.map((row) => (
        <li key={row.key}>
          <Link to={hrefOf(row.key)} className="block rounded-control px-2 py-2 text-sm text-fg transition-colors transition-ui hover:bg-sunken">
            <span className="flex items-baseline gap-3">
              <span className="min-w-0 flex-1">{labelOf(row.key)}</span>
              {row.owners.length > 1 && (
                <span className="text-xs text-subtle">
                  {row.owners.map((owner) => `${owner.name ?? t('flow.owner.none')} ${owner.count}`).join(' · ')}
                </span>
              )}
              <b className="tabular font-semibold">{row.count}</b>
            </span>
            <span aria-hidden="true" className="mt-1.5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-chart-track">
              {row.companies > 0 && <span className="bg-chart" style={width(row.companies)} />}
              {row.funds > 0 && <span className="bg-chart-2" style={width(row.funds)} />}
            </span>
            <span className="sr-only">, {t('flow.overview.split', { companies: row.companies, funds: row.funds })}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Companies by name, each a link to its lead, with the date of its next step when it has one. */
function Names({ cards, today }: { cards: readonly LeadFlowBoardCard[]; today: string }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {cards.map((card) => (
        <li key={card.id} className="min-w-0">
          <Link to={`/leads/${card.id}`} className="flex min-h-7 items-center gap-2 rounded-control bg-surface px-2 text-sm text-fg ring-1 ring-inset ring-line transition-colors transition-ui hover:bg-sunken">
            <bdi className="truncate">{card.company_name}</bdi>
            <span className="text-xs text-subtle empty:hidden"><DueDate card={card} today={today} /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** One status: its count, the companies at it, and the funds folded away, because there are many of them. */
function StatusPlace({ row, today, href }: { row: OverviewRow<BoardStatus>; today: string; href: string }) {
  const { t, language } = useI18n();
  const named = [...row.cards].sort((a, b) => a.company_name.localeCompare(b.company_name, localeOf(language)));
  const funds = named.filter((card) => card.company_kind === 'fund');
  const companies = named.filter((card) => card.company_kind !== 'fund');
  return (
    <li className="grid gap-x-6 gap-y-2 py-3 md:grid-cols-[180px_minmax(0,1fr)]">
      <Link to={href} className="flex min-h-7 items-center gap-2 self-start text-sm font-medium text-fg hover:underline">
        <StatusLabel status={row.key} />
        <b className="tabular font-semibold">{row.count}</b>
      </Link>
      <div className="flex min-w-0 flex-col gap-2">
        {companies.length > 0 && <Names cards={companies} today={today} />}
        {funds.length > 0 && (
          <details open={companies.length === 0 && funds.length <= 5}>
            <summary className="w-fit cursor-pointer text-sm text-muted">{t('companies.kind.funds')} <span className="tabular">{funds.length}</span></summary>
            <div className="mt-2"><Names cards={funds} today={today} /></div>
          </details>
        )}
      </div>
    </li>
  );
}

function Legend() {
  const { t } = useI18n();
  return (
    <span aria-hidden="true" className="flex items-center gap-3 text-xs text-subtle">
      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-chart" />{t('companies.kind.companies')}</span>
      <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-chart-2" />{t('companies.kind.funds')}</span>
    </span>
  );
}

export function FlowOverview({ cards, today, params, empty }: FlowOverviewProps) {
  const { t } = useI18n();
  const text = useFlowText();
  const { total, statuses, next, gaps } = overviewOf(cards, today);
  if (total === 0) return empty;
  const ofTotal = <span className="text-xs text-subtle">{t('flow.overview.of', { total })}</span>;

  return (
    <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-2">
      <Section title={t('flow.overview.status')} badge={ofTotal} landmark className="lg:col-span-2">
        <ul className="divide-y divide-line">
          {statuses.map((row) => <StatusPlace key={row.key} row={row} today={today} href={listHref(params, 'status', row.key)} />)}
        </ul>
      </Section>
      {gaps.length > 0 && (
        <Section title={t('flow.overview.gaps')} badge={ofTotal} actions={<Legend />} landmark>
          <Rows rows={gaps} max={total} labelOf={(gap) => t(`flow.gap.${gap}`)} hrefOf={(gap) => listHref(params, 'gap', gap)} />
        </Section>
      )}
      <Section title={t('flow.overview.next')} badge={ofTotal} landmark>
        <Rows rows={next} max={total} labelOf={text.kindLabel} hrefOf={(kind) => listHref(params, 'next', kind)} />
      </Section>
    </div>
  );
}
