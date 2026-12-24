// Lead flow: every lead that is in the flow, as an overview of where they all stand, or grouped by step as a table or
// a board, with a quick view beside the table. Filters, the view and the open card live in the address.

import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChartNoAxesColumn, Inbox, List, SearchX, SquareKanban } from 'lucide-react';
import { COMPANY_KINDS } from '@ymt/domain';
import { useProfile } from '@/features/auth/index.ts';
import { localeOf, useI18n } from '@/shared/i18n/index.ts';
import { todayUtc } from '@/shared/lib/days.ts';
import {
  Button, ButtonLink, EmptyState, ErrorBox, FilterBar, FilterChip, Loaded, Notice, PageBody, PageHeader, SearchField, SegmentedControl, SkeletonRows,
  useHotkeys, useMediaQuery,
} from '@/shared/ui/index.ts';
import { FLOW_BOARD_LIMIT, leadFlowBoardQuery } from '@/features/flow/index.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { FlowBoard } from '../components/FlowBoard.tsx';
import { FlowOverview } from '../components/FlowOverview.tsx';
import { FlowPeek } from '../components/FlowPeek.tsx';
import { FlowTable } from '../components/FlowTable.tsx';
import {
  NO_OWNER, applyFilters, filterChoices, isFiltered, needsPerson, readFilters, readView, sortCards, type FlowSort, type FlowView,
} from '../components/flowFilters.ts';
import { chosenCards, overviewChoice, overviewOf } from '../components/flowOverview.ts';
import { boardStatusLabel } from '../boardStatus.ts';
import { isOverdueCard, useFlowText } from '@/features/flow/components/flowText.ts';

const PHONE = '(max-width: 767px)';
/** Up to this many people the overview shows side by side; more go into a menu. */
const OWNER_SEGMENTS = 3;
const EVERYONE = 'all';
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

  const view: FlowView = readView(params);
  const filters = useMemo(() => readFilters(params), [params]);
  const visible = useMemo(
    () => sortCards(applyFilters(cards, filters, profile.id, today), sort, locale),
    [cards, filters, profile.id, today, sort, locale],
  );
  // The overview leaves out the filters that it is there to choose.
  const overview = useMemo(
    () => overviewOf(applyFilters(cards, { ...filters, needsMe: false, overdue: false, step: null, status: null, gap: null }, profile.id, today), today, locale),
    [cards, filters, profile.id, today, locale],
  );
  const choice = useMemo(() => overviewChoice(overview, filters), [overview, filters]);
  const chosen = useMemo(() => chosenCards(overview, choice, locale), [overview, choice, locale]);
  const listed = view === 'overview' ? chosen : visible;
  const choices = useMemo(() => filterChoices(cards, locale), [cards, locale]);
  const peekId = Number(params.get('peek'));
  const peekCard = view !== 'board' && !phone ? (cards.find((card) => card.id === peekId) ?? null) : null;

  /** Changes the address in place: a null value removes the parameter. The view stays unless it is changed too. */
  function change(changes: Record<string, string | null>) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('view', readView(previous));
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      return next;
    }, { replace: true });
  }

  const clearFilters = () => change({ q: null, needs: 'all', overdue: null, market: null, kind: null, owner: null, step: null, status: null, gap: null });

  /** The table shows the leads that were chosen in the overview, not only those that need the reader. */
  const changeView = (next: FlowView) => change({
    view: next, peek: null, ...(view === 'overview' && (filters.status !== null || filters.gap !== null) ? { needs: 'all' } : {}),
  });

  function openCard(card: LeadFlowBoardCard) {
    if (phone) void navigate(`/leads/${card.id}`);
    else change({ peek: String(card.id) });
  }

  function movePeek(step: 1 | -1) {
    if (peekCard === null) return;
    const next = listed[listed.findIndex((card) => card.id === peekCard.id) + step];
    if (next) change({ peek: String(next.id) });
  }

  useHotkeys({
    j: () => movePeek(1),
    k: () => movePeek(-1),
    o: () => { if (peekCard) void navigate(`/leads/${peekCard.id}`); },
    b: () => changeView('board'),
    l: () => { if (view !== 'table') changeView('table'); },
  });

  const needsMeCount = cards.filter((card) => needsPerson(card, profile.id)).length;
  const overdueCount = cards.filter((card) => isOverdueCard(card, today)).length;
  const ownerName = (key: string) => choices.owners.find((owner) => owner.key === key)?.name ?? t('flow.owner.none');
  const ownerSegments = view === 'overview' && choices.owners.length > 1 && choices.owners.length <= OWNER_SEGMENTS;
  const clearLabel = (filter: string) => t('flow.filter.clear', { filter });

  // Filters a link sets (from the overview, or Today). They have no menu: a chip shows only while one is on.
  const narrowed = [
    { key: 'step', label: t('flow.filter.step'), value: filters.step && text.stepLabel(filters.step) },
    { key: 'status', label: t('flow.col.status'), value: filters.status && boardStatusLabel(t, filters.status) },
    { key: 'gap', label: t('flow.gap'), value: filters.gap && t(`flow.gap.${filters.gap}`) },
  ].flatMap(({ key, label, value }) => (value === null ? [] : [{ key, label, value }]));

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
            onChange={changeView}
            options={[{ key: 'overview', label: t('flow.view.overview'), icon: ChartNoAxesColumn }, { key: 'table', label: t('flow.view.table'), icon: List }, { key: 'board', label: t('flow.view.board'), icon: SquareKanban }]}
          />
        )}
      >
        <SearchField label={t('flow.search')} value={filters.query} onChange={(query) => change({ q: query })} />
        {view !== 'overview' && (
        <FilterChip
          label={t('flow.filter.needsMe')}
          value={filters.needsMe ? String(needsMeCount) : undefined}
          onClick={() => change({ needs: filters.needsMe ? 'all' : null })}
          onClear={() => change({ needs: 'all' })}
          clearLabel={clearLabel(t('flow.filter.needsMe'))}
        />
        )}
        {view !== 'overview' && (
        <FilterChip
          label={t('flow.filter.overdue')}
          value={filters.overdue ? String(overdueCount) : undefined}
          onClick={() => change({ overdue: filters.overdue ? null : '1' })}
          onClear={() => change({ overdue: null })}
          clearLabel={clearLabel(t('flow.filter.overdue'))}
        />
        )}
        {view !== 'overview' && narrowed.map(({ key, label, value }) => (
          <FilterChip key={key} label={label} value={value} onClear={() => change({ [key]: null })} clearLabel={clearLabel(label)} />
        ))}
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
        {ownerSegments && (
          <SegmentedControl
            label={t('flow.filter.owner')}
            value={filters.owner ?? EVERYONE}
            onChange={(owner) => change({ owner: owner === EVERYONE ? null : owner })}
            options={[{ key: EVERYONE, label: t('flow.owner.all') }, ...choices.owners.map((owner) => ({ key: owner.key, label: owner.name ?? t('flow.owner.none') }))]}
          />
        )}
        {!ownerSegments && (choices.owners.length > 1 || filters.owner !== null) && (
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
      {view === 'overview' && (
        <Loaded query={board} skeleton={<div className="p-4 md:p-5"><SkeletonRows rows={6} /></div>}>
          {() => (
            <FlowOverview
              overview={overview}
              choice={choice}
              cards={chosen}
              today={today}
              onChoose={(next) => change({ status: next?.by === 'status' ? next.key : null, gap: next?.by === 'gap' ? next.key : null, peek: null })}
              selectedId={peekCard?.id ?? null}
              onOpen={openCard}
              empty={empty}
            />
          )}
        </Loaded>
      )}
      {view === 'table' && (
        <FlowTable
          cards={visible}
          today={today}
          sort={sort}
          onSort={(key) => setSort((previous) => ({ key, direction: previous.key === key && previous.direction === 'asc' ? 'desc' : 'asc' }))}
          selectedId={peekCard?.id ?? null}
          onOpen={openCard}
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
