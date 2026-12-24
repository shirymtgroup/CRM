// Tasks: everything that is still to do, in one place – mine, everyone's, and what clients owe us – by when it is due,
// with the tasks that have no date at the end. Tick to finish, postpone from the row, open to edit. The view, the
// person and the search live in the address.

import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CircleAlert, ClipboardCheck, ListPlus, SearchX, type LucideIcon } from 'lucide-react';
import { useProfile } from '@/features/auth/index.ts';
import { shortDay, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { addDays, todayUtc } from '@/shared/lib/days.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { useAddressSwitch } from '@/shared/lib/useAddressSwitch.ts';
import {
  AgentMark, Avatar, Badge, Button, Checkbox, CountBadge, EmptyState, FilterBar, FilterChip, Loaded, Menu, Notice, PageBody, PageHeader, SearchField,
  SegmentedControl, SkeletonRows, buttonClasses, useHotkeys, useToast,
} from '@/shared/ui/index.ts';
import {
  DONE_LIST_LIMIT, TASK_LIST_LIMIT, clientCommitmentsQuery, doneTasksQuery, isOverdue, openTasksQuery, peopleQuery, setTaskDueDate,
  type TaskWithCompany,
} from '../api.ts';
import { TaskDialog, type TaskDialogMode } from '../components/TaskDialog.tsx';
import { groupTasks, type TaskGroup } from '../groups.ts';
import { useTaskDone } from '../hooks/useTaskDone.ts';

export const TASK_VIEWS = ['mine', 'all', 'client', 'done'] as const;
export type TaskView = (typeof TASK_VIEWS)[number];

const GROUP_KEYS: Record<TaskGroup | 'done', StringKey> = {
  overdue: 'tasks.group.overdue', today: 'tasks.group.today', week: 'tasks.group.week', later: 'tasks.group.later', none: 'tasks.group.none', done: 'tasks.group.done',
};
const EMPTY: Record<TaskView, { title: StringKey; hint?: StringKey; icon: LucideIcon }> = {
  mine: { title: 'tasks.empty.mine', hint: 'tasks.empty.mineHint', icon: ClipboardCheck },
  all: { title: 'tasks.empty.all', icon: ClipboardCheck },
  client: { title: 'tasks.empty.client', hint: 'tasks.empty.clientHint', icon: ClipboardCheck },
  done: { title: 'tasks.empty.done', icon: ClipboardCheck },
};

function viewQuery(view: TaskView, userId: string) {
  if (view === 'mine') return openTasksQuery({ assigneeId: userId });
  if (view === 'client') return clientCommitmentsQuery();
  if (view === 'done') return doneTasksQuery();
  return openTasksQuery();
}

function matches(task: TaskWithCompany, query: string): boolean {
  const term = query.trim().toLocaleLowerCase();
  return term === '' || [task.description, task.company?.name, task.lead?.business_need, task.assignee?.display_name]
    .some((value) => value?.toLocaleLowerCase().includes(term));
}

interface TaskRowProps {
  task: TaskWithCompany;
  today: string;
  /** Whose task it is; left out in the person's own list. */
  showPerson: boolean;
  onDone: (done: boolean) => void;
  onEdit: () => void;
  onPostpone: (day: string | null) => void;
}

function TaskRow({ task, today, showPerson, onDone, onEdit, onPostpone }: TaskRowProps) {
  const { t, language } = useI18n();
  const overdue = isOverdue(task, today);
  const days = [
    { key: 'today', label: t('tasks.postpone.today'), day: today }, { key: 'tomorrow', label: t('tasks.postpone.tomorrow'), day: addDays(today, 1) },
    { key: 'week', label: t('tasks.postpone.week'), day: addDays(today, 7) }, { key: 'none', label: t('tasks.postpone.none'), day: null },
  ].filter((choice) => choice.day !== task.due_date);
  return (
    <li className="group flex min-h-[52px] items-center gap-3 px-3 py-2 hover:bg-sunken">
      <span className="flex h-8 w-6 shrink-0 items-center justify-center">
        <Checkbox aria-label={t(task.done ? 'tasks.markOpen' : 'tasks.markDone', { task: task.description })} checked={task.done} onChange={(event) => onDone(event.target.checked)} />
      </span>
      <span className="min-w-0 flex-1">
        <button type="button" data-task-row onClick={onEdit} aria-label={t('tasks.edit', { task: task.description })}
          className={`block max-w-full text-start text-sm [overflow-wrap:anywhere] hover:underline ${task.done ? 'text-subtle line-through' : 'font-medium text-fg'}`}>
          <span dir="auto" className="line-clamp-2">{task.description}</span>
        </button>
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-subtle">
          {task.company && <Link to={`/companies/${task.company.id}`} dir="auto" className="truncate hover:text-fg hover:underline">{task.company.name}</Link>}
          {task.lead && <><span aria-hidden="true" className="max-md:hidden">·</span><Link to={`/leads/${task.lead.id}`} dir="auto" className="max-w-80 truncate hover:text-fg hover:underline">{task.lead.business_need}</Link></>}
        </span>
      </span>
      {task.via_agent && <AgentMark className="max-md:hidden">{t('tasks.byAgent')}</AgentMark>}
      {task.is_client_commitment && <Badge tone="signal">{t('tasks.commitment')}</Badge>}
      {showPerson && task.assignee && (
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted max-md:hidden"><Avatar name={task.assignee.display_name} size={24} /><bdi>{task.assignee.display_name}</bdi></span>
      )}
      {task.due_date && (
        <span className={`tabular flex shrink-0 items-center gap-1 text-xs ${overdue ? 'font-semibold text-danger-fg' : 'text-subtle'}`}>
          {overdue && <><CircleAlert aria-hidden="true" size={13} /><span className="sr-only">{t('tasks.overdue')}</span></>}
          <time dateTime={task.due_date}>{shortDay(task.due_date, language)}</time>
        </span>
      )}
      {!task.done && (
        <Menu
          label={t('tasks.postpone', { task: task.description })}
          align="end"
          trigger={(props) => (
            <button type="button" {...props} aria-label={t('tasks.postpone', { task: task.description })} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
              <CalendarClock aria-hidden="true" size={15} />
            </button>
          )}
          items={days.map(({ key, label, day }) => ({ key, label, onSelect: () => onPostpone(day) }))}
        />
      )}
    </li>
  );
}

export function TasksPage() {
  const { t, language } = useI18n();
  const toast = useToast();
  const profile = useProfile();
  const body = useRef<HTMLDivElement>(null);
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useAddressSwitch('new');
  const [editing, setEditing] = useState<TaskWithCompany | null>(null);
  const dialog: TaskDialogMode | null = editing ? { kind: 'edit', task: editing } : creating ? { kind: 'new' } : null;

  const asked = params.get('view');
  const view: TaskView = TASK_VIEWS.find((key) => key === asked) ?? 'mine';
  const person = params.get('who');
  const query = params.get('q') ?? '';

  const list = useQuery(viewQuery(view, profile.id));
  const people = useQuery({ ...peopleQuery(), enabled: view !== 'mine' });
  const { isDone, setDone } = useTaskDone(list.dataUpdatedAt);
  const move = useAction(setTaskDueDate, { invalidates: [['tasks'], ['leads']] });
  const today = todayUtc();
  const byPerson = view !== 'mine' && person !== null;

  const tasks = useMemo(
    () => (list.data ?? []).filter((task) => isDone(task) === (view === 'done') && (!byPerson || task.assignee_id === person) && matches(task, query)),
    [list.data, isDone, view, byPerson, person, query],
  );
  const groups = view === 'done' ? (tasks.length > 0 ? [{ group: 'done' as const, tasks }] : []) : groupTasks(tasks, today);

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

  function closeDialog() {
    setEditing(null);
    if (creating) setCreating(false);
  }

  async function postpone(task: TaskWithCompany, day: string | null, undoable = true) {
    if (await move.run(task.id, day) === undefined) {
      toast({ tone: 'error', title: t('tasks.saveFailed') });
      return;
    }
    toast({
      tone: 'success',
      title: day === null ? t('tasks.dateCleared') : t('tasks.moved', { date: shortDay(day, language) }),
      action: undoable ? { label: t('tasks.undo'), onClick: () => { void postpone(task, task.due_date, false); } } : undefined,
    });
  }

  function moveFocus(step: 1 | -1) {
    const rows = Array.from(body.current?.querySelectorAll<HTMLElement>('[data-task-row]') ?? []);
    const next = rows[rows.findIndex((row) => row === document.activeElement) + step] ?? (step === 1 ? rows[0] : rows.at(-1));
    next?.focus();
  }

  useHotkeys({
    n: () => setCreating(true),
    j: () => moveFocus(1),
    k: () => moveFocus(-1),
  });

  const nothing = (list.data ?? []).length === 0;
  const empty = EMPTY[view];
  const personName = people.data?.find((item) => item.id === person)?.display_name;
  const limit = view === 'done' ? DONE_LIST_LIMIT : TASK_LIST_LIMIT;
  const newTask = <Button icon={ListPlus} kbd="N" onClick={() => setCreating(true)}>{t('tasks.new')}</Button>;

  return (
    <PageBody layout="flush">
      <PageHeader title={t('nav.tasks')} actions={newTask} />
      <FilterBar wrap>
        <SegmentedControl label={t('tasks.view')} value={view} onChange={(next) => change({ view: next === 'mine' ? null : next, who: next === 'mine' ? null : person })}
          options={TASK_VIEWS.map((key) => ({ key, label: t(`tasks.view.${key}`) }))} />
        {view !== 'mine' && (
          <FilterChip label={t('tasks.person')} value={person === null ? undefined : (personName ?? '…')} onClear={() => change({ who: null })} clearLabel={t('tasks.clearPerson')}
            options={(people.data ?? []).map((item) => ({ key: item.id, label: item.display_name }))} onSelect={(key) => change({ who: key })} />
        )}
        <SearchField label={t('tasks.search')} value={query} onChange={(next) => change({ q: next })} />
      </FilterBar>
      <div ref={body} className="mx-auto flex max-w-[1080px] flex-col gap-6 p-3 md:p-6">
        {(list.data ?? []).length >= limit && <Notice className="mb-0">{t('tasks.limit', { count: limit })}</Notice>}
        <Loaded query={list} skeleton={<SkeletonRows rows={8} />}>
          {() => (groups.length === 0
            ? nothing
              ? <EmptyState icon={empty.icon} title={t(empty.title)} action={view === 'done' ? undefined : newTask}>{empty.hint && t(empty.hint)}</EmptyState>
              : <EmptyState icon={tasks.length === 0 && query === '' && !byPerson ? empty.icon : SearchX} title={query === '' && !byPerson ? t(empty.title) : t('tasks.noMatch')} />
            : groups.map(({ group, tasks: rows }) => (
              <section key={group} aria-labelledby={`tasks-${group}`}>
                <div className={`mb-2.5 flex min-h-7 items-center gap-2 ${group === 'overdue' ? 'text-danger-fg' : 'text-fg'}`}>
                  <h2 id={`tasks-${group}`} className="text-sm font-semibold">{t(GROUP_KEYS[group])}</h2>
                  <CountBadge tone={group === 'overdue' ? 'hot' : 'quiet'} count={rows.length} label={t('tasks.openCount', { count: rows.length })} />
                </div>
                <ul aria-labelledby={`tasks-${group}`} className="divide-y divide-line rounded-card border border-line bg-surface">
                  {rows.map((task) => (
                    <TaskRow key={task.id} task={{ ...task, done: isDone(task) }} today={today} showPerson={view !== 'mine'}
                      onDone={(done) => { void setDone(task.id, done); }} onEdit={() => setEditing(task)} onPostpone={(day) => { void postpone(task, day); }} />
                  ))}
                </ul>
              </section>
            )))}
        </Loaded>
      </div>
      <TaskDialog key={editing?.id ?? 'new'} mode={dialog} onClose={closeDialog} />
    </PageBody>
  );
}
