// Lead flow: every lead that is in the flow, grouped by step, as a table or a board, with a quick view beside
// the table. Filters, the view and the open card live in the address.

import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Inbox, List, SearchX, SquareKanban } from 'lucide-react';
import { COMPANY_KINDS } from '@ymt/domain';
import { useProfile } from '@/features/auth/index.ts';
import { localeOf, useI18n } from '@/shared/i18n/index.ts';
import { todayUtc } from '@/shared/lib/days.ts';
import {
  Button, ButtonLink, EmptyState, ErrorBox, FilterBar, FilterChip, Notice, PageBody, PageHeader, SearchField, SegmentedControl, SkeletonRows,
  useHotkeys, useMediaQuery,
} from '@/shared/ui/index.ts';
import { FLOW_BOARD_LIMIT, leadFlowBoardQuery } from '@/features/flow/index.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { FlowBoard } from '../components/FlowBoard.tsx';
import { FlowPeek } from '../components/FlowPeek.tsx';
import { FlowTable } from '../components/FlowTable.tsx';
import {
  NO_OWNER, applyFilters, filterChoices, isFiltered, needsPerson, readFilters, sortCards, type FlowSort, type FlowView,
} from '../components/flowFilters.ts';
import { isOverdueCard, useFlowText } from '@/features/flow/components/flowText.ts';

const PHONE = '(max-width: 767px)';
const NO_CARDS: readonly LeadFlowBoardCard[] = [];

export function FlowPage() {
  const { t, language } = useI18n();
  const text = useFlowText();
  const profile = useProfile();
  const navigate = useNavigate();
  const phone = useMediaQuery(PHONE);
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = useState<FlowSort>({ key: 'due', direction: 'asc' });

  const board = useQuery(leadFlowBoardQuery({ owner: 'all', userId: profile.id }));
  const cards = board.data ?? NO_CARDS;
  const today = todayUtc();
  const locale = localeOf(language);

  const view: FlowView = params.get('view') === 'board' ? 'board' : 'table';
  const filters = useMemo(() => readFilters(params), [params]);
  const visible = useMemo(
    () => sortCards(applyFilters(cards, filters, profile.id, today), sort, locale),
    [cards, filters, profile.id, today, sort, locale],
  );
  const choices = useMemo(() => filterChoices(cards, locale), [cards, locale]);
  const peekId = Number(params.get('peek'));
  const peekCard = view === 'table' && !phone ? (cards.find((card) => card.id === peekId) ?? null) : null;

  /** Changes the address in place: a null value removes the parameter. */
  function change(changes: Record<string, string | null>) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      return next;
    }, { replace: true });
  }

  const clearFilters = () => change({ q: null, needs: 'all', overdue: null, market: null, kind: null, owner: null, step: null });

  function movePeek(step: 1 | -1) {
    if (peekCard === null) return;
    const next = visible[visible.findIndex((card) => card.id === peekCard.id) + step];
    if (next) change({ peek: String(next.id) });
  }

  useHotkeys({
    j: () => movePeek(1),
    k: () => movePeek(-1),
    o: () => { if (peekCard) void navigate(`/leads/${peekCard.id}`); },
    b: () => change({ view: 'board', peek: null }),
    l: () => change({ view: null }),
  });

  const needsMeCount = cards.filter((card) => needsPerson(card, profile.id)).length;
  const overdueCount = cards.filter((card) => isOverdueCard(card, today)).length;
  const ownerName = (key: string) => choices.owners.find((owner) => owner.key === key)?.name ?? t('flow.owner.none');
  const clearLabel = (filter: string) => t('flow.filter.clear', { filter });

  const empty = cards.length === 0
    ? (
      <EmptyState icon={Inbox} title={t('flow.empty.title')} action={<ButtonLink to="/review" variant="primary">{t('flow.empty.review')}</ButtonLink>}>
        {t('flow.empty.body')}
      </EmptyState>
    )
    : (
      <EmptyState icon={SearchX} title={t('flow.noMatch.title')} action={isFiltered(filters) ? <Button variant="secondary" onClick={clearFilters}>{t('flow.noMatch.clear')}</Button> : undefined} />
    );

  return (
    <PageBody layout="flush">
      <PageHeader title={t('nav.flow')} />
      <FilterBar
        end={(
          <SegmentedControl
            label={t('flow.view')}
            value={view}
            onChange={(next) => change({ view: next === 'board' ? 'board' : null, peek: null })}
            options={[{ key: 'table', label: t('flow.view.table'), icon: List }, { key: 'board', label: t('flow.view.board'), icon: SquareKanban }]}
          />
        )}
      >
        <SearchField label={t('flow.search')} value={filters.query} onChange={(query) => change({ q: query })} />
        <FilterChip
          label={t('flow.filter.needsMe')}
          value={filters.needsMe ? String(needsMeCount) : undefined}
          onClick={() => change({ needs: filters.needsMe ? 'all' : null })}
          onClear={() => change({ needs: 'all' })}
          clearLabel={clearLabel(t('flow.filter.needsMe'))}
        />
        <FilterChip
          label={t('flow.filter.overdue')}
          value={filters.overdue ? String(overdueCount) : undefined}
          onClick={() => change({ overdue: filters.overdue ? null : '1' })}
          onClear={() => change({ overdue: null })}
          clearLabel={clearLabel(t('flow.filter.overdue'))}
        />
        {filters.step !== null && (
          <FilterChip
            label={t('flow.filter.step')}
            value={text.stepLabel(filters.step)}
            onClear={() => change({ step: null })}
            clearLabel={clearLabel(t('flow.filter.step'))}
          />
        )}
        <FilterChip
          label={t('companies.kind.label')}
          value={filters.kind === null ? undefined : t(`companies.kind.${filters.kind}`)}
          options={COMPANY_KINDS.map((kind) => ({ key: kind, label: t(`companies.kind.${kind}`) }))}
          onSelect={(kind) => change({ kind })}
          onClear={() => change({ kind: null })}
          clearLabel={clearLabel(t('companies.kind.label'))}
        />
        {(choices.markets.length > 0 || filters.market !== null) && (
          <FilterChip
            label={t('flow.filter.market')}
            value={filters.market ?? undefined}
            options={choices.markets.map((market) => ({ key: market, label: market }))}
            onSelect={(market) => change({ market })}
            onClear={() => change({ market: null })}
            clearLabel={clearLabel(t('flow.filter.market'))}
          />
        )}
        {(choices.owners.length > 1 || filters.owner !== null) && (
          <FilterChip
            label={t('flow.filter.owner')}
            value={filters.owner === null ? undefined : ownerName(filters.owner)}
            options={choices.owners.map((owner) => ({ key: owner.key, label: owner.key === NO_OWNER || owner.name === null ? t('flow.owner.none') : owner.name }))}
            onSelect={(owner) => change({ owner })}
            onClear={() => change({ owner: null })}
            clearLabel={clearLabel(t('flow.filter.owner'))}
          />
        )}
      </FilterBar>
      {cards.length >= FLOW_BOARD_LIMIT && <Notice className="mx-3 mt-3 md:mx-5">{t('flow.limit', { count: FLOW_BOARD_LIMIT })}</Notice>}
      {view === 'table' && (
        <FlowTable
          cards={visible}
          today={today}
          sort={sort}
          onSort={(key) => setSort((previous) => ({ key, direction: previous.key === key && previous.direction === 'asc' ? 'desc' : 'asc' }))}
          selectedId={peekCard?.id ?? null}
          onOpen={(card) => {
            if (phone) void navigate(`/leads/${card.id}`);
            else change({ peek: String(card.id) });
          }}
          empty={empty}
          loading={board.data === undefined && !board.error}
          error={board.data === undefined ? (board.error?.message ?? null) : null}
          onRetry={() => { void board.refetch(); }}
        />
      )}
      {view === 'board' && (
        board.data === undefined
          ? <div className="p-4 md:p-5">{board.error ? <ErrorBox message={board.error.message} onRetry={() => { void board.refetch(); }} /> : <SkeletonRows rows={6} />}</div>
          : visible.length === 0 ? empty : <FlowBoard cards={visible} today={today} />
      )}
      <FlowPeek card={peekCard} today={today} onClose={() => change({ peek: null })} />
    </PageBody>
  );
}
