// Today: what waits for the signed-in person. Tiles for the two queues, then Overdue, Today and Next 7 days built
// from their leads and tasks, and their lead flow at the side.

import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Coffee, Plus } from 'lucide-react';
import { useProfile } from '@/features/auth/index.ts';
import { leadFlowBoardQuery } from '@/features/flow/index.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { addDays, useFlowText } from '@/features/flow/components/flowText.ts';
import { myMeetingsUntilQuery } from '@/features/meetings/index.ts';
import type { MeetingItem } from '@/features/meetings/index.ts';
import { openTasksQuery, setTaskDone, todayUtc } from '@/features/tasks/index.ts';
import type { TaskWithCompany } from '@/features/tasks/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Button, ButtonLink, EmptyState, ErrorBox, PageHeader, Skeleton, StatTile, useHotkeys, useToast } from '@/shared/ui/index.ts';
import { myPendingDraftsQuery } from '../api.ts';
import { MyFlowCard } from '../components/MyFlowCard.tsx';
import { NewTaskDialog, type TaskCompany } from '../components/NewTaskDialog.tsx';
import { TodaySections } from '../components/TodaySections.tsx';
import { WEEK_DAYS, todayLists, todayTiles } from '../components/todayItems.ts';

const NO_CARDS: readonly LeadFlowBoardCard[] = [];
const NO_TASKS: readonly TaskWithCompany[] = [];
const NO_MEETINGS: readonly MeetingItem[] = [];
const SKELETON_ROWS = 6;

function greetingKey(hour: number) {
  return hour < 12 ? 'today.morning' : hour < 18 ? 'today.afternoon' : 'today.evening';
}

export function TodayPage() {
  const { t } = useI18n();
  const format = useFormat();
  const text = useFlowText();
  const toast = useToast();
  const profile = useProfile();
  const body = useRef<HTMLDivElement>(null);
  const [newTask, setNewTask] = useState(false);
  /** Tasks ticked here: they leave the list at once, before the database answers. */
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set());

  const board = useQuery(leadFlowBoardQuery({ owner: 'me', userId: profile.id }));
  const tasks = useQuery(openTasksQuery({ assigneeId: profile.id }));
  const drafts = useQuery(myPendingDraftsQuery({ userId: profile.id }));
  const today = todayUtc();
  // My meetings up to the end of the coming week, those waiting for a summary included.
  const meetings = useQuery(myMeetingsUntilQuery({ userId: profile.id, until: `${addDays(today, WEEK_DAYS + 1)}T00:00:00.000Z` }));
  const markDone = useAction(setTaskDone, { invalidates: [['tasks'], ['leads']] });

  const cards = board.data ?? NO_CARDS;
  const myMeetings = meetings.data ?? NO_MEETINGS;
  const openTasks = tasks.data ?? NO_TASKS;
  const lists = useMemo(
    () => todayLists(cards, openTasks.filter((task) => !ticked.has(task.id)), today, myMeetings),
    [cards, openTasks, ticked, today, myMeetings],
  );
  const tiles = useMemo(() => todayTiles(cards, today, myMeetings), [cards, today, myMeetings]);
  const companies = useMemo(() => {
    const byId = new Map<number, TaskCompany>();
    for (const card of cards) byId.set(card.company_id, { id: card.company_id, name: card.company_name });
    return [...byId.values()];
  }, [cards]);

  const untick = (id: number) => setTicked((previous) => new Set([...previous].filter((item) => item !== id)));

  async function setDone(id: number, done: boolean) {
    if (done) setTicked((previous) => new Set(previous).add(id));
    else untick(id);
    const saved = await markDone.run(id, done);
    if (saved === undefined) {
      // Refused: the row is put back as it was.
      if (done) untick(id);
      toast({ tone: 'error', title: t('today.task.failed') });
    } else if (done) {
      toast({ tone: 'success', title: t('today.task.doneToast'), action: { label: t('today.task.undo'), onClick: () => { void setDone(id, false); } } });
    }
  }

  function moveFocus(step: 1 | -1) {
    const rows = Array.from(body.current?.querySelectorAll<HTMLElement>('[data-today-row]') ?? []);
    const next = rows[rows.findIndex((row) => row === document.activeElement) + step] ?? (step === 1 ? rows[0] : rows.at(-1));
    next?.focus();
  }

  useHotkeys({
    j: () => moveFocus(1),
    k: () => moveFocus(-1),
    t: () => setNewTask(true),
    // "G T" is the shell's way to this screen: the T is then not ours.
    'g t': () => undefined,
  });

  const loading = (board.data === undefined && !board.error) || (tasks.data === undefined && !tasks.error);
  const failed = [board, tasks].find((query) => query.data === undefined && query.error);
  const shown = lists.overdue.length + lists.today.length + lists.week.length;
  const date = format.longDate(new Date());
  const later = lists.later;

  return (
    <div ref={body}>
      <PageHeader title={t('today.title')} actions={<Button variant="secondary" icon={Plus} kbd="T" onClick={() => setNewTask(true)}>{t('today.newTask')}</Button>} />
      <div className="grid grid-cols-1 items-start gap-7 min-[1041px]:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-6">
          <div>
            <h2 className="tight text-2xl font-bold text-fg md:text-3xl"><bdi>{t(greetingKey(new Date().getHours()), { name: profile.display_name })}</bdi></h2>
            <p className="mt-1 text-md text-muted">
              {loading || failed
                ? date
                : lists.needsMe === 0 ? t('today.summaryClear', { date }) : t('today.summary', { date, count: lists.needsMe, overdue: lists.overdue.length })}
            </p>
          </div>

          <section aria-label={t('today.tiles')} className="grid grid-cols-2 gap-3 rail:grid-cols-4">
            {board.data === undefined && !board.error
              ? Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-[98px] rounded-card" />)
              : (
                <>
                  <StatTile label={t('today.tile.review')} value={tiles.review} to="/review" attention={tiles.review > 0} />
                  <StatTile label={t('today.tile.drafts')} value={drafts.data?.count ?? 0} to="/outreach?view=approve" attention={(drafts.data?.count ?? 0) > 0} />
                  <StatTile
                    label={t('today.tile.waiting')}
                    value={tiles.waiting}
                    to="/flow?step=waiting&needs=all"
                    detail={tiles.followupsDue > 0 ? t('today.tile.waitingDetail', { count: tiles.followupsDue }) : undefined}
                  />
                  <StatTile
                    label={t('today.tile.meetings')}
                    value={tiles.meetings}
                    to="/meetings"
                    detail={tiles.nextMeetingAt === null ? undefined : t('today.tile.meetingsDetail', { when: `${text.day(tiles.nextMeetingAt)} ${format.time(tiles.nextMeetingAt)}` })}
                  />
                </>
              )}
          </section>

          <ErrorBox
            message={drafts.error?.message ?? meetings.error?.message ?? markDone.error}
            onRetry={drafts.error ? () => { void drafts.refetch(); } : meetings.error ? () => { void meetings.refetch(); } : undefined}
          />

          {failed
            ? <ErrorBox message={failed.error?.message} onRetry={() => { void board.refetch(); void tasks.refetch(); }} />
            : loading
              ? (
                <div role="status" aria-label={t('common.loading')} className="divide-y divide-line rounded-card border border-line">
                  {Array.from({ length: SKELETON_ROWS }, (_, index) => (
                    <div key={index} className="flex h-[52px] items-center gap-3 px-3">
                      <Skeleton className="h-8 w-8 rounded-tile" />
                      <Skeleton className={`h-3 ${index % 2 === 0 ? 'w-7/12' : 'w-5/12'}`} />
                    </div>
                  ))}
                </div>
              )
              : shown === 0
                ? (
                  <div className="rounded-card border border-line">
                    <EmptyState
                      icon={Coffee}
                      title={t('today.clear.title')}
                      action={(
                        <span className="flex flex-wrap justify-center gap-2">
                          <ButtonLink to="/review">{t('today.goReview')}</ButtonLink>
                          <ButtonLink to="/flow">{t('today.goFlow')}</ButtonLink>
                        </span>
                      )}
                    >
                      {later === null || later.day === null
                        ? t('today.clear.body')
                        : t('today.clear.next', {
                          what: later.kind === 'task' ? later.task.description : later.kind === 'card' ? `${later.card.company_name}: ${text.actionLabel(later.card)}`
                            : later.kind === 'meeting' ? later.meeting.title : t('today.reviewRow.title'),
                          date: text.day(later.day),
                        })}
                    </EmptyState>
                  </div>
                )
                : <TodaySections lists={lists} onTaskDone={(id) => { void setDone(id, true); }} />}
        </div>

        <aside className="flex min-w-0 flex-col gap-5">
          {board.data === undefined ? (!board.error && <Skeleton className="h-[320px] rounded-card" />) : <MyFlowCard cards={cards} />}
        </aside>
      </div>
      <NewTaskDialog open={newTask} onClose={() => setNewTask(false)} companies={companies} assigneeId={profile.id} />
    </div>
  );
}
