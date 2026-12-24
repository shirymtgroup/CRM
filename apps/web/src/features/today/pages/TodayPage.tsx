// Today: the day of the signed-in person, or of the whole team (`?all=1`): Today, Overdue, Time to check and Next 7 days, built
// from the leads, meetings, drafts and tasks. The person's own lead flow is a short summary at the side.

import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Coffee, Plus } from 'lucide-react';
import { useProfile } from '@/features/auth/index.ts';
import { leadFlowBoardQuery } from '@/features/flow/index.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { useFlowText } from '@/features/flow/components/flowText.ts';
import { scheduledMeetingsUntilQuery } from '@/features/meetings/index.ts';
import type { MeetingItem } from '@/features/meetings/index.ts';
import type { CompanyChoice } from '@/features/companyPicker/index.ts';
import { openTasksQuery } from '@/features/tasks/index.ts';
import { TaskDialog } from '@/features/tasks/components/TaskDialog.tsx';
import { useTaskDone } from '@/features/tasks/hooks/useTaskDone.ts';
import type { TaskWithCompany } from '@/features/tasks/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { addDays, todayUtc } from '@/shared/lib/days.ts';
import { Button, ButtonLink, EmptyState, ErrorBox, PageHeader, SegmentedControl, Skeleton, useHotkeys } from '@/shared/ui/index.ts';
import { pendingDraftsQuery } from '../api.ts';
import { MyFlowCard } from '../components/MyFlowCard.tsx';
import { TodaySections } from '../components/TodaySections.tsx';
import { WEEK_DAYS, onlyMine, todayLists } from '../components/todayItems.ts';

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
  const profile = useProfile();
  const body = useRef<HTMLDivElement>(null);
  const [newTask, setNewTask] = useState(false);

  const [params, setParams] = useSearchParams();
  const mine = params.get('all') !== '1';

  const board = useQuery(leadFlowBoardQuery({ owner: 'all', userId: profile.id }));
  const tasks = useQuery(openTasksQuery());
  const drafts = useQuery(pendingDraftsQuery({ userId: mine ? profile.id : null }));
  const today = todayUtc();
  // The meetings up to the end of the coming week, those waiting for a summary included.
  const meetings = useQuery(scheduledMeetingsUntilQuery({ until: `${addDays(today, WEEK_DAYS + 1)}T00:00:00.000Z` }));
  const { isDone, setDone, error: doneError } = useTaskDone(tasks.dataUpdatedAt);

  const sources = useMemo(() => {
    // What a client owes is nobody's own task (rule R-TASK-05); the Tasks screen lists it.
    const team = { cards: board.data ?? NO_CARDS, meetings: meetings.data ?? NO_MEETINGS, tasks: (tasks.data ?? NO_TASKS).filter((task) => !task.is_client_commitment) };
    return mine ? onlyMine(team, profile.id) : team;
  }, [board.data, meetings.data, tasks.data, mine, profile.id]);
  const { cards, tasks: openTasks } = sources;
  const myCards = useMemo(() => cards.filter((card) => card.owner_id === profile.id), [cards, profile.id]);
  const lists = useMemo(
    () => todayLists({ ...sources, tasks: sources.tasks.filter((task) => !isDone(task)), drafts: drafts.data, today }),
    [sources, isDone, today, drafts.data],
  );
  const companies = useMemo(() => {
    const byId = new Map<number, CompanyChoice>();
    for (const card of myCards) byId.set(card.company_id, { id: card.company_id, name: card.company_name });
    return [...byId.values()];
  }, [myCards]);

  function moveFocus(step: 1 | -1) {
    const rows = Array.from(body.current?.querySelectorAll<HTMLElement>('[data-today-row]') ?? []);
    const next = rows[rows.findIndex((row) => row === document.activeElement) + step] ?? (step === 1 ? rows[0] : rows.at(-1));
    next?.focus();
  }

  useHotkeys({
    j: () => moveFocus(1),
    k: () => moveFocus(-1),
    t: () => setNewTask(true),
  });

  const loading = (board.data === undefined && !board.error) || (tasks.data === undefined && !tasks.error);
  const failed = [board, tasks].find((query) => query.data === undefined && query.error);
  const undated = openTasks.filter((task) => task.due_date === null && !isDone(task)).length;
  const shown = lists.overdue.length + lists.today.length + lists.check.length + lists.week.length;
  const date = format.longDate(new Date());
  const later = lists.later;

  return (
    <div ref={body}>
      <PageHeader title={t('today.title')} actions={(
        <>
          <SegmentedControl label={t('today.scope.label')} value={mine ? 'mine' : 'all'} onChange={(next) => setParams(next === 'all' ? { all: '1' } : {}, { replace: true })}
            options={[{ key: 'mine', label: t('today.scope.mine') }, { key: 'all', label: t('today.scope.all') }]} />
          <Button variant="secondary" icon={Plus} kbd="T" onClick={() => setNewTask(true)}>{t('today.newTask')}</Button>
        </>
      )} />
      <div className="grid grid-cols-1 items-start gap-7 min-[1041px]:grid-cols-[minmax(0,1fr)_260px]">
        <div className="flex min-w-0 flex-col gap-6">
          <div>
            <h2 className="tight text-2xl font-bold text-fg md:text-3xl"><bdi>{t(greetingKey(new Date().getHours()), { name: profile.display_name })}</bdi></h2>
            <p className="mt-1 text-md text-muted">
              {loading || failed
                ? date
                : lists.waiting === 0 ? t(mine ? 'today.summaryClear' : 'today.summaryClearAll', { date })
                  : t(mine ? 'today.summary' : 'today.summaryAll', { date, count: lists.waiting, overdue: lists.overdue.length })}
            </p>
          </div>

          <ErrorBox
            message={drafts.error?.message ?? meetings.error?.message ?? doneError}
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
                      title={t(mine ? 'today.clear.title' : 'today.clear.titleAll')}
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
                            : later.kind === 'meeting' ? later.meeting.title : '',
                          date: text.day(later.day),
                        })}
                    </EmptyState>
                  </div>
                )
                : <TodaySections lists={lists} ownerId={mine ? profile.id : null} onTaskDone={(id) => { void setDone(id, true); }} />}
          {/* Tasks without a day are in no section here, so they are named instead of being forgotten. */}
          {undated > 0 && (
            <p className="text-sm text-muted">
              {t('tasks.undatedLink')} <Link to="/tasks" className="font-medium text-link hover:underline">{t('tasks.undatedNote', { count: undated })}</Link>
            </p>
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-5 min-[1041px]:pt-1">
          {board.data === undefined ? (!board.error && <Skeleton className="h-[200px] rounded-card" />) : <MyFlowCard cards={myCards} />}
        </aside>
      </div>
      <TaskDialog mode={newTask ? { kind: 'new' } : null} onClose={() => setNewTask(false)} suggestions={companies} />
    </div>
  );
}
