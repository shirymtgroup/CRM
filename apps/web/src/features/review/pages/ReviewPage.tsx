// All leads of the review (/review/list): the leads waiting for a decision, as a queue beside the open lead, with every detail. Accept acts at once; Verify, Defer and
// Reject ask for their note, date or reason. After a decision the lead leaves the list at once and the next one opens;
// if the database refuses, the lead comes back with the reason. Deferred and rejected leads are views of their own.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Inbox, SearchX } from 'lucide-react';
import { useProfile } from '@/features/auth/index.ts';
import { DecisionDialog, decisionDoneText } from '@/features/leads/components/LeadDecision.tsx';
import { useDecideLead } from '@/features/leads/hooks/useDecideLead.ts';
import {
  flagLabel, isDecidable, markLeadOpened, offeringsQuery, type AskedDecision, type DecisionKind, type LeadDecision,
} from '@/features/leads/index.ts';
import { peopleQuery } from '@/features/tasks/index.ts';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import {
  Button, ButtonLink, EmptyState, ErrorBox, FilterBar, FilterChip, PageBody, PageHeader, QueueList, SegmentedControl, Skeleton, SkeletonRows, SplitView,
  useHotkeys, useToast,
} from '@/shared/ui/index.ts';
import { REVIEW_VIEWS, VIEW_STATUSES, isReviewView, reviewQueueQuery, type ReviewView } from '../api.ts';
import { ReviewBar } from '../components/ReviewBar.tsx';
import { ReviewDetail } from '../components/ReviewDetail.tsx';
import { ReviewItem } from '../components/ReviewItem.tsx';
import {
  NONE, NO_FILTERS, filterChoices, filterQueue, hasFilters, nextAfter, orderQueue, scoreQueue, type QueueEntry, type ReviewFilters, type ReviewScope,
} from '../queue.ts';

/** The status a decision leaves the lead in: a lead that stays in the current view is shown again after it is saved. */
const STATUS_AFTER: Record<DecisionKind, string> = { accept: 'open', verify: 'verify', defer: 'deferred', reject: 'rejected' };

function QueueSkeleton() {
  return (
    <div className="md:grid md:h-full md:grid-cols-[minmax(0,1fr)_200px] wide:grid-cols-[minmax(0,1fr)_232px]">
      <div className="flex flex-col gap-3 border-line p-3 md:order-2 md:border-s">
        {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-4 w-3/4" />)}
      </div>
      <div className="hidden flex-col gap-4 p-6 md:flex"><Skeleton className="h-7 w-72" /><SkeletonRows rows={6} /></div>
    </div>
  );
}

export function ReviewPage() {
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const navigate = useNavigate();
  const me = useProfile();
  const [params, setParams] = useSearchParams();
  const requested = params.get('view');
  const view: ReviewView = isReviewView(requested) ? requested : 'review';
  const queue = useQuery(reviewQueueQuery(view));
  const offerings = useQuery(offeringsQuery());
  const people = useQuery(peopleQuery());
  const { decide, busy } = useDecideLead();
  const [filters, setFilters] = useState<ReviewFilters>(NO_FILTERS);
  const [hidden, setHidden] = useState<ReadonlySet<number>>(() => new Set());
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [asking, setAsking] = useState<AskedDecision | null>(null);
  const opened = useRef(new Set<number>());

  // Scores wait for the catalogue (the offering part); a catalogue that cannot be read scores that part as none.
  const ready = queue.data !== undefined && !offerings.isPending;
  const ordered = useMemo(
    () => (queue.data && !offerings.isPending ? orderQueue(scoreQueue(queue.data, offerings.data ?? []), view) : []),
    [queue.data, offerings.data, offerings.isPending, view],
  );
  const choices = useMemo(() => filterChoices(ordered), [ordered]);
  const visible = filterQueue(ordered, filters, me.id).filter((entry) => !hidden.has(entry.lead.id));
  const selected: QueueEntry | undefined = visible.find((entry) => entry.lead.id === selectedId) ?? visible[0];
  const position = selected ? visible.indexOf(selected) + 1 : 0;
  const lead = selected?.lead;
  const canDecide = lead !== undefined && isDecidable(lead.status) && lead.owner_id !== null;

  // The first time a waiting lead is opened is stored, so the decision can say how long the review took.
  const openedId = lead && lead.opened_at === null && isDecidable(lead.status) ? lead.id : null;
  useEffect(() => {
    if (openedId === null || opened.current.has(openedId)) return;
    opened.current.add(openedId);
    markLeadOpened(openedId).catch(() => undefined);
  }, [openedId]);

  function chooseView(next: ReviewView) {
    setParams(next === 'review' ? {} : { view: next }, { replace: true });
    // Leads hidden after a decision belong to the view they left; in another view they may be the ones to show.
    setHidden(new Set());
    setSelectedId(null);
    setDetailOpen(false);
  }

  function select(id: number) {
    setSelectedId(id);
    setDetailOpen(true);
  }

  async function send(entry: QueueEntry, choice: LeadDecision) {
    const { id } = entry.lead;
    const company = entry.lead.company.name;
    setAsking(null);
    setHidden((list) => new Set(list).add(id));
    setSelectedId(nextAfter(visible, id));
    const failure = await decide(id, choice);
    const stays = VIEW_STATUSES[view].some((status) => status === STATUS_AFTER[choice.decision]);
    if (failure === null) {
      if (stays) setHidden((list) => new Set([...list].filter((item) => item !== id)));
      toast({
        tone: 'success',
        title: decisionDoneText(t, format, choice, company),
        action: choice.decision === 'accept' ? { label: t('review.openFlow'), onClick: () => { void navigate('/flow'); } } : undefined,
      });
      return;
    }
    setHidden((list) => new Set([...list].filter((item) => item !== id)));
    setSelectedId(id);
    toast({ tone: 'error', title: t('leads.review.failed', { reason: failure }) });
  }

  function onDecide(decision: DecisionKind) {
    if (!selected || !canDecide || asking !== null) return;
    if (decision === 'accept') void send(selected, { decision: 'accept' });
    else setAsking(decision);
  }

  function move(step: number) {
    if (asking !== null || visible.length === 0) return;
    // The list itself handles J / K while it has the focus.
    if (document.activeElement?.getAttribute('role') === 'listbox') return;
    const next = visible[Math.min(visible.length - 1, Math.max(0, position - 1 + step))];
    if (next) setSelectedId(next.lead.id);
  }

  useHotkeys({
    a: () => onDecide('accept'),
    v: () => onDecide('verify'),
    d: () => onDecide('defer'),
    r: () => onDecide('reject'),
    o: () => { if (lead && asking === null) void navigate(`/leads/${lead.id}`); },
    j: () => move(1),
    k: () => move(-1),
    ...Object.fromEntries(REVIEW_VIEWS.map((item, index) => [String(index + 1), () => { if (asking === null) chooseView(item); }])),
  });

  const setFilter = (changes: Partial<ReviewFilters>) => {
    setFilters({ ...filters, ...changes });
    setSelectedId(null);
  };
  const clear = (name: string) => t('review.filter.clear', { filter: name });
  const ownerName = (id: string | null) => (id === NONE ? t('review.filter.noOwner') : choices.owners.find((owner) => owner.id === id)?.name);
  const templateName = (id: string | null) => (id === NONE ? t('review.filter.noTemplate') : choices.templates.find((item) => item.id === id)?.code);

  const empty = ordered.length === 0;
  const content = (() => {
    if (queue.error) return <div className="p-4 md:p-6"><ErrorBox message={queue.error.message} onRetry={() => { void queue.refetch(); }} /></div>;
    if (!ready) return <QueueSkeleton />;
    if (empty) {
      return (
        <EmptyState
          icon={Inbox}
          title={t(`review.empty.${view}` satisfies StringKey)}
          action={view === 'review' ? <ButtonLink to="/search" variant="primary">{t('review.goTemplates')}</ButtonLink> : undefined}
        >
          {view === 'review' ? t('review.emptyHint') : undefined}
        </EmptyState>
      );
    }
    if (!selected || !lead) {
      return (
        <EmptyState icon={SearchX} title={t('review.noMatch')}
          action={hasFilters(filters) ? <Button variant="secondary" onClick={() => setFilter(NO_FILTERS)}>{t('review.filter.clearAll')}</Button> : undefined} />
      );
    }
    return (
      <SplitView
        layout="rail"
        className="min-h-0 flex-1"
        resizeKey="review"
        detailOpen={detailOpen}
        onBack={() => setDetailOpen(false)}
        backLabel={t('review.back', { index: position, total: visible.length })}
        master={(
          <>
            <div className="sticky top-0 z-[2] border-b border-line bg-surface/95 px-3 py-2 text-xs text-subtle backdrop-blur-md">
              {view === 'review' || view === 'verify' ? t('review.sortedByScore') : t('review.sortedByDecision')}
            </div>
            <QueueList label={t('review.queue')} selectedKey={String(lead.id)} onSelect={(key) => select(Number(key))}>
              {visible.map((entry) => <ReviewItem key={entry.lead.id} entry={entry} />)}
            </QueueList>
          </>
        )}
        detail={(
          <>
            <ReviewDetail key={lead.id} entry={selected} offerings={offerings.data ?? []} position={position} total={visible.length} />
            <ReviewBar lead={lead} people={people.data ?? []} onDecide={onDecide} busy={busy} />
          </>
        )}
      />
    );
  })();

  return (
    <PageBody layout="flush" className="flex flex-col">
      <PageHeader title={t('review.allLeads')} breadcrumb={[{ label: t('review.title'), to: '/review' }]} />
      <FilterBar
        end={(
          <SegmentedControl
            label={t('review.view.label')}
            value={view}
            onChange={chooseView}
            options={REVIEW_VIEWS.map((item) => ({ key: item, label: t(`review.view.${item}` satisfies StringKey) }))}
          />
        )}
      >
        <SegmentedControl<ReviewScope>
          label={t('review.scope.label')}
          value={filters.scope}
          onChange={(scope) => setFilter({ scope })}
          options={[{ key: 'all', label: t('review.scope.all') }, { key: 'mine', label: t('review.scope.mine') }]}
        />
        <FilterChip
          label={t('review.filter.owner')}
          value={filters.owner === null ? undefined : ownerName(filters.owner)}
          onClear={() => setFilter({ owner: null })}
          clearLabel={clear(t('review.filter.owner'))}
          options={[
            ...(choices.ownerless ? [{ key: NONE, label: t('review.filter.noOwner') }] : []),
            ...choices.owners.map((owner) => ({ key: owner.id, label: owner.name })),
          ]}
          onSelect={(owner) => setFilter({ owner })}
        />
        {(choices.templates.length > 0 || filters.template !== null) && (
          <FilterChip
            label={t('review.filter.template')}
            value={filters.template === null ? undefined : templateName(filters.template)}
            onClear={() => setFilter({ template: null })}
            clearLabel={clear(t('review.filter.template'))}
            options={[
              ...choices.templates.map((item) => ({ key: item.id, label: item.code })),
              ...(choices.templateless ? [{ key: NONE, label: t('review.filter.noTemplate') }] : []),
            ]}
            onSelect={(template) => setFilter({ template })}
          />
        )}
        <FilterChip
          label={t('review.filter.market')}
          value={filters.market ?? undefined}
          onClear={() => setFilter({ market: null })}
          clearLabel={clear(t('review.filter.market'))}
          options={choices.markets.map((market) => ({ key: market, label: market }))}
          onSelect={(market) => setFilter({ market })}
        />
        {(choices.flags.length > 0 || filters.flag !== null) && (
          <FilterChip
            label={t('review.filter.flag')}
            value={filters.flag === null ? undefined : flagLabel(t, filters.flag)}
            onClear={() => setFilter({ flag: null })}
            clearLabel={clear(t('review.filter.flag'))}
            options={choices.flags.map((flag) => ({ key: flag, label: flagLabel(t, flag) }))}
            onSelect={(flag) => setFilter({ flag })}
          />
        )}
      </FilterBar>
      <div className="flex min-h-0 flex-1 flex-col">{content}</div>
      <DecisionDialog
        lead={lead && asking !== null ? { id: lead.id, company_name: lead.company.name, owner_id: lead.owner_id } : null}
        decision={asking}
        onClose={() => setAsking(null)}
        onDecide={(choice) => { if (selected) void send(selected, choice); }}
      />
    </PageBody>
  );
}
