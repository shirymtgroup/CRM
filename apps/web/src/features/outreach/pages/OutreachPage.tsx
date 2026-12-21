// Outreach: the drafts a person approves and sends, and the people a follow-up is due to. Nothing is ever sent by the
// system: a person approves a draft, sends it from their own mail, LinkedIn or WhatsApp, and marks it sent.
//
// Views (?view=): approve (pending drafts), send (approved, not yet marked sent), followups (follow-ups due), sent and
// rejected (history). ?draft=<id> or ?person=<contactId> opens an item. What stops the next step is shown before
// anyone clicks, from the same gate functions the database runs. After a decision the item leaves the list at once
// and the next one opens; if the database refuses, it comes back with the reason.

import { useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Inbox, SearchX } from 'lucide-react';
import { DRAFT_CHANNELS, DRAFT_KINDS } from '@ymt/domain';
import { useProfile } from '@/features/auth/index.ts';
import { peopleQuery } from '@/features/tasks/index.ts';
import { useI18n, type StringKey } from '@/shared/i18n/index.ts';
import {
  Button, ButtonLink, EmptyState, ErrorBox, FilterBar, FilterChip, PageBody, PageHeader, QueueList, SegmentedControl, Skeleton, SkeletonRows, SplitView,
  useHotkeys, useToast,
} from '@/shared/ui/index.ts';
import {
  WAITING_STATUSES, approveDraft, followupsDueQuery, isMine, logSentMessage, markDraftSent, outreachQueueQuery, outreachSettingsQuery, rejectDraft,
  type FollowupDue, type QueueDraft,
} from '../api.ts';
import { refusalText } from '../blockers.ts';
import { FollowupDialog } from '../components/ComposeDialog.tsx';
import { DraftBar, type DraftDecision } from '../components/DraftBar.tsx';
import { DraftDetail } from '../components/DraftDetail.tsx';
import { EditDraftDialog, RejectDialog, SentTimeDialog } from '../components/DraftDialogs.tsx';
import { DraftItem } from '../components/DraftItem.tsx';
import { FollowupDetail, FollowupItem, followupKey } from '../components/FollowupParts.tsx';
import { OUTREACH_INVALIDATES } from '../hooks/useOutreachAction.ts';
import { OUTREACH_VIEWS, channelLabel, kindLabel, viewFromParams, type OutreachView } from '../labels.ts';

type Scope = 'mine' | 'all';
interface Filters {
  scope: Scope;
  channel: string | null;
  kind: string | null;
}
const NO_FILTERS: Filters = { scope: 'mine', channel: null, kind: null };
const NO_DRAFTS: readonly QueueDraft[] = [];
const NO_FOLLOWUPS: readonly FollowupDue[] = [];
const HISTORY: Partial<Record<OutreachView, string>> = { sent: 'sent', rejected: 'rejected' };

/** The key to show after `key` leaves the list: the next one, else the one before, else none. */
export function nextKeyAfter(keys: readonly string[], key: string): string | null {
  const index = keys.indexOf(key);
  if (index === -1) return keys[0] ?? null;
  return keys[index + 1] ?? keys[index - 1] ?? null;
}

function QueueSkeleton() {
  return (
    <div className="md:grid md:h-full md:grid-cols-[320px_minmax(0,1fr)] wide:grid-cols-[380px_minmax(0,1fr)]">
      <div className="flex flex-col gap-4 border-line p-4 md:border-e">
        {Array.from({ length: 5 }, (_, index) => <div key={index} className="flex flex-col gap-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-full" /></div>)}
      </div>
      <div className="hidden flex-col gap-4 p-6 md:flex"><Skeleton className="h-7 w-72" /><SkeletonRows rows={6} /></div>
    </div>
  );
}

export function OutreachPage() {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const me = useProfile();
  const [params, setParams] = useSearchParams();
  const view = viewFromParams(params);
  const history = HISTORY[view];
  const waiting = useQuery(outreachQueueQuery(WAITING_STATUSES));
  const past = useQuery({ ...outreachQueueQuery([history ?? 'sent']), enabled: history !== undefined });
  const followups = useQuery(followupsDueQuery(null));
  const settings = useQuery(outreachSettingsQuery());
  const people = useQuery(peopleQuery());
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  // The address may name one message (`?draft=`) or one follow-up (`?person=`): a lead's next step links here.
  const { key: visit } = useLocation();
  const named = params.get('draft') ?? (params.has('person') ? `p${params.get('person') ?? ''}` : null);
  const [seenVisit, setSeenVisit] = useState(visit);
  const [selectedKey, setSelectedKey] = useState(named);
  /** The selected item is the one the address names, until the person moves on: then no other may take its place. */
  const [following, setFollowing] = useState(named !== null);
  const [detailOpen, setDetailOpen] = useState(named !== null);
  if (visit !== seenVisit) {
    // A link from this same screen, such as "Open the queue" after writing a follow-up.
    setSeenVisit(visit);
    setSelectedKey(named);
    setFollowing(named !== null);
    setDetailOpen(named !== null);
  }
  const [asking, setAsking] = useState<'edit' | 'reject' | 'send' | 'logged' | 'write' | null>(null);
  const [busy, setBusy] = useState(false);
  const names = useMemo(() => new Map((people.data ?? []).map((person) => [person.id, person.display_name])), [people.data]);

  const source = history ? past : waiting;
  const allDrafts = source.data ?? NO_DRAFTS;
  const ofView = (drafts: readonly QueueDraft[], target: OutreachView) => drafts.filter((draft) => (target === 'approve' ? draft.status === 'pending'
    : target === 'send' ? draft.status === 'approved' : draft.status === HISTORY[target]));
  const inScope = (draft: QueueDraft, scope: Scope) => scope === 'all' || isMine(draft, me.id);
  const passes = (draft: QueueDraft, scope: Scope) => inScope(draft, scope)
    && (filters.channel === null || draft.channel === filters.channel) && (filters.kind === null || draft.kind === filters.kind);
  const followupPasses = (row: FollowupDue, scope: Scope) => (scope === 'all' || row.lead_owner_id === me.id)
    && (filters.channel === null || row.channel === filters.channel);

  const namedIsOthers = following && filters.scope === 'mine' && (view === 'followups'
    ? (followups.data ?? NO_FOLLOWUPS).some((row) => followupKey(row) === selectedKey && !followupPasses(row, 'mine'))
    : ofView(allDrafts, view).some((item) => String(item.id) === selectedKey && !inScope(item, 'mine')));
  if (namedIsOthers) setFilters({ ...filters, scope: 'all' });

  const drafts = view === 'followups' ? NO_DRAFTS : ofView(allDrafts, view).filter((draft) => passes(draft, filters.scope) && !hidden.has(String(draft.id)));
  const due = (followups.data ?? NO_FOLLOWUPS).filter((row) => followupPasses(row, filters.scope) && !hidden.has(followupKey(row)));
  const keys = view === 'followups' ? due.map(followupKey) : drafts.map((draft) => String(draft.id));
  const missing = following && selectedKey !== null && !keys.includes(selectedKey);
  const key = selectedKey !== null && keys.includes(selectedKey) ? selectedKey : missing ? null : keys[0] ?? null;
  const position = key === null ? 0 : keys.indexOf(key) + 1;
  const draft = view === 'followups' ? undefined : drafts.find((item) => String(item.id) === key);
  const followup = view === 'followups' ? due.find((row) => followupKey(row) === key) : undefined;
  /** Of everyone's, how many the person's own filter hides. */
  const othersOnly = filters.scope === 'mine' && keys.length === 0 && (view === 'followups'
    ? (followups.data ?? NO_FOLLOWUPS).some((row) => followupPasses(row, 'all'))
    : ofView(allDrafts, view).some((item) => passes(item, 'all')));

  const counts: Partial<Record<OutreachView, number>> = {
    approve: ofView(waiting.data ?? NO_DRAFTS, 'approve').filter((item) => inScope(item, filters.scope)).length,
    send: ofView(waiting.data ?? NO_DRAFTS, 'send').filter((item) => inScope(item, filters.scope)).length,
    followups: (followups.data ?? NO_FOLLOWUPS).filter((row) => filters.scope === 'all' || row.lead_owner_id === me.id).length,
  };

  /** The person's own choice (or the item after the one they decided on), no longer the address's. */
  function choose(next: string | null) {
    setSelectedKey(next);
    setFollowing(false);
  }

  function chooseView(next: OutreachView) {
    setParams(next === 'approve' ? {} : { view: next }, { replace: true });
    choose(null);
    setDetailOpen(false);
    if (next === 'followups') setFilters({ ...filters, kind: null });
  }

  function select(next: string) {
    choose(next);
    setDetailOpen(true);
  }

  const unhide = (itemKey: string) => setHidden((list) => new Set([...list].filter((item) => item !== itemKey)));

  /** Takes the item out of the list at once, runs the change, and puts it back with the reason if it is refused. */
  async function act(itemKey: string, change: () => Promise<unknown>, done: string) {
    setAsking(null);
    setBusy(true);
    setHidden((list) => new Set(list).add(itemKey));
    choose(nextKeyAfter(keys, itemKey));
    try {
      await change();
      await Promise.all(OUTREACH_INVALIDATES.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      toast({ tone: 'success', title: done });
    } catch (error) {
      setSelectedKey(itemKey);
      toast({ tone: 'error', title: t('outreach.failed', { reason: refusalText(t, error) }) });
      void queryClient.invalidateQueries({ queryKey: ['drafts'] });
    } finally {
      unhide(itemKey);
      setBusy(false);
    }
  }

  function onDecide(decision: DraftDecision) {
    if (!draft || busy || asking !== null) return;
    if (decision === 'approve') {
      if (draft.status !== 'pending' || draft.blockers.length > 0) return;
      void act(String(draft.id), () => approveDraft(draft.id), t('outreach.approved', { name: draft.contact_name ?? '' }));
    } else if (decision === 'edit') {
      if (draft.status === 'pending') setAsking('edit');
    } else if (decision === 'reject') {
      if (draft.status === 'pending') setAsking('reject');
    } else if (draft.status === 'approved' && draft.blockers.length === 0) {
      setAsking('send');
    }
  }

  function move(step: number) {
    if (asking !== null || keys.length === 0) return;
    if (document.activeElement?.getAttribute('role') === 'listbox') return;
    const next = keys[Math.min(keys.length - 1, Math.max(0, position - 1 + step))];
    if (next) choose(next);
  }

  useHotkeys({
    a: () => onDecide('approve'),
    e: () => onDecide('edit'),
    r: () => onDecide('reject'),
    s: () => onDecide('send'),
    w: () => { if (followup && followup.blockers.length === 0 && asking === null) setAsking('write'); },
    j: () => move(1),
    k: () => move(-1),
    ...Object.fromEntries(OUTREACH_VIEWS.map((item, index) => [String(index + 1), () => { if (asking === null) chooseView(item); }])),
  });

  const setFilter = (changes: Partial<Filters>) => {
    setFilters({ ...filters, ...changes });
    choose(null);
  };
  const clear = (name: string) => t('outreach.filter.clear', { filter: name });
  const query = view === 'followups' ? followups : source;
  const ready = query.data !== undefined;

  const content = (() => {
    if (query.error && !ready) return <div className="p-4 md:p-6"><ErrorBox message={query.error.message} onRetry={() => { void query.refetch(); }} /></div>;
    if (!ready) return <QueueSkeleton />;
    if (keys.length === 0) {
      if (othersOnly) {
        return (
          <EmptyState icon={Inbox} title={t(`outreach.empty.${view}` satisfies StringKey)}
            action={<Button variant="secondary" onClick={() => setFilter({ scope: 'all' })}>{t('outreach.showEveryone')}</Button>}>
            {t('outreach.othersWaiting')}
          </EmptyState>
        );
      }
      if (filters.channel !== null || filters.kind !== null) {
        return <EmptyState icon={SearchX} title={t('outreach.noMatch')} action={<Button variant="secondary" onClick={() => setFilter({ channel: null, kind: null })}>{t('outreach.filter.clearAll')}</Button>} />;
      }
      return (
        <EmptyState icon={Inbox} title={t(`outreach.empty.${view}` satisfies StringKey)}
          action={view === 'approve' ? <ButtonLink to="/flow" variant="primary">{t('outreach.goFlow')}</ButtonLink> : undefined}>
          {view === 'approve' ? t('outreach.emptyHint') : undefined}
        </EmptyState>
      );
    }
    return (
      <SplitView
        className="min-h-0 flex-1"
        resizeKey="outreach"
        detailOpen={detailOpen}
        onBack={() => setDetailOpen(false)}
        backLabel={missing ? t('outreach.gone.back') : t('outreach.back', { index: position, total: keys.length })}
        master={(
          <>
            <QueueList label={t(`outreach.list.${view}` satisfies StringKey)} selectedKey={key} onSelect={select}>
              {view === 'followups' ? due.map((row) => <FollowupItem key={followupKey(row)} row={row} />) : drafts.map((item) => <DraftItem key={item.id} draft={item} />)}
            </QueueList>
          </>
        )}
        detail={draft ? (
          <>
            <DraftDetail key={draft.id} draft={draft} position={position} total={keys.length} names={names}
              optOut={settings.data ? (draft.language === 'he' ? settings.data.opt_out_he : settings.data.opt_out_en) : null} />
            <DraftBar draft={draft} busy={busy} onDecide={onDecide} names={names} />
          </>
        ) : followup ? (
          <FollowupDetail key={followupKey(followup)} row={followup} position={position} total={keys.length} busy={busy}
            onWrite={() => setAsking('write')} onLogged={() => setAsking('logged')} />
        ) : missing ? (
          <EmptyState icon={Inbox} title={t('outreach.gone.title')}>{t('outreach.gone.body')}</EmptyState>
        ) : null}
      />
    );
  })();

  const viewOptions = OUTREACH_VIEWS.map((item) => ({ key: item, label: t(`outreach.view.${item}` satisfies StringKey), count: counts[item] }));

  return (
    <PageBody layout="flush" className="flex flex-col">
      <PageHeader title={t('outreach.title')} />
      <FilterBar end={<SegmentedControl label={t('outreach.view.label')} value={view} onChange={chooseView} options={viewOptions} />}>
        <SegmentedControl<Scope>
          label={t('outreach.scope.label')}
          value={filters.scope}
          onChange={(scope) => setFilter({ scope })}
          options={[{ key: 'mine', label: t('outreach.scope.mine') }, { key: 'all', label: t('outreach.scope.all') }]}
        />
        <FilterChip
          label={t('outreach.filter.channel')}
          value={filters.channel === null ? undefined : channelLabel(t, filters.channel)}
          onClear={() => setFilter({ channel: null })}
          clearLabel={clear(t('outreach.filter.channel'))}
          options={DRAFT_CHANNELS.map((channel) => ({ key: channel, label: channelLabel(t, channel) }))}
          onSelect={(channel) => setFilter({ channel })}
        />
        {view !== 'followups' && (
          <FilterChip
            label={t('outreach.filter.kind')}
            value={filters.kind === null ? undefined : kindLabel(t, filters.kind)}
            onClear={() => setFilter({ kind: null })}
            clearLabel={clear(t('outreach.filter.kind'))}
            options={DRAFT_KINDS.map((kind) => ({ key: kind, label: kindLabel(t, kind) }))}
            onSelect={(kind) => setFilter({ kind })}
          />
        )}
      </FilterBar>
      <div className="flex min-h-0 flex-1 flex-col">{content}</div>
      <EditDraftDialog draft={asking === 'edit' && draft ? draft : null} onClose={() => setAsking(null)} />
      <RejectDialog
        draft={asking === 'reject' && draft ? draft : null}
        onClose={() => setAsking(null)}
        onReject={(note) => { if (draft) void act(String(draft.id), () => rejectDraft(draft.id, note), t('outreach.rejected', { name: draft.contact_name ?? '' })); }}
      />
      <SentTimeDialog
        open={asking === 'send' && draft !== undefined}
        title={t('outreach.sent.title', { name: draft?.contact_name ?? '' })}
        body={t('outreach.sent.body')}
        confirmLabel={t('outreach.markSent')}
        onClose={() => setAsking(null)}
        onConfirm={(sentAt) => { if (draft) void act(String(draft.id), () => markDraftSent(draft.id, sentAt), t('outreach.markedSent', { name: draft.contact_name ?? '' })); }}
      />
      <SentTimeDialog
        open={asking === 'logged' && followup !== undefined}
        title={t('outreach.followup.loggedTitle', { name: followup?.contact_name ?? '' })}
        body={t('outreach.followup.loggedBody')}
        confirmLabel={t('outreach.followup.log')}
        onClose={() => setAsking(null)}
        onConfirm={(sentAt) => {
          if (followup) void act(followupKey(followup), () => logSentMessage(followup.contact_id, sentAt), t('outreach.followup.logged', { name: followup.contact_name ?? '' }));
        }}
      />
      <FollowupDialog followup={asking === 'write' && followup ? followup : null} onClose={() => setAsking(null)} />
    </PageBody>
  );
}
