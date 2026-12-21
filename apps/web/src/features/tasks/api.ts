// Every read and write of tasks.

import { queryOptions, type QueryKey } from '@tanstack/react-query';
import { todayUtc } from '@/shared/lib/days.ts';
import { supabase } from '@/shared/supabase/client.ts';
import { throwIfError, unwrap } from '@/shared/supabase/index.ts';
import type { Tables } from '@/shared/supabase/index.ts';

export const TASK_LIST_LIMIT = 500;
/** How many done tasks the Tasks screen shows. */
export const DONE_LIST_LIMIT = 100;

export type Task = Tables<'tasks'>;
export type Person = Pick<Tables<'profiles'>, 'id' | 'display_name'>;
export const TASK_DESCRIPTION_MAX = 500;
/** A task with the name of the person it is assigned to. */
export type TaskWithAssignee = Task & { assignee: Person | null };
/** A task as the lists of several companies show it: with its company and, if it is about one, its lead. */
export type TaskWithCompany = TaskWithAssignee & {
  company: Pick<Tables<'companies'>, 'id' | 'name'> | null;
  lead: Pick<Tables<'leads'>, 'id' | 'business_need'> | null;
};

export interface TaskInput {
  /** A task made by hand belongs to a company (rule R-TASK-02). */
  company_id: number;
  /** The lead it is about, if any. */
  lead_id?: number | null;
  description: string;
  /** The listed person (a profile id) it is assigned to: their own tasks are "my tasks". */
  assignee_id: string;
  /** YYYY-MM-DD */
  due_date?: string | null;
  /** The client owes this, not YMT: it is chased, and left out of "my tasks" (rule R-TASK-05). */
  is_client_commitment?: boolean;
}

/** What can be changed on a task by hand; whether it is done has its own function. */
export type TaskChanges = Partial<Pick<Task, 'description' | 'assignee_id' | 'due_date' | 'is_client_commitment'>>;

const ASSIGNEE = 'assignee:profiles(id, display_name)';
export const TASK_COLUMNS = `*, company:companies(id, name), lead:leads(id, business_need), ${ASSIGNEE}`;

/** One type for the keys of all lists over several companies, so a screen can switch between them. */
const listKey = (...parts: unknown[]): QueryKey => ['tasks', ...parts];

/** A task is overdue when it is open and its due date is before today, in UTC (rule R-TASK-06). */
export function isOverdue(task: Pick<Task, 'due_date' | 'done'>, today: string = todayUtc()): boolean {
  return !task.done && task.due_date !== null && task.due_date < today;
}

/**
 * Open tasks, earliest due date first, tasks without a date last (rule R-TASK-03), at most 500.
 * With `assigneeId` (a profile id): only that person's own tasks, without client commitments (rule R-TASK-05).
 */
export function openTasksQuery({ assigneeId }: { assigneeId?: string } = {}) {
  return queryOptions({
    queryKey: listKey('open', { assigneeId: assigneeId ?? null }),
    queryFn: async (): Promise<TaskWithCompany[]> => {
      let query = supabase.from('tasks').select(TASK_COLUMNS).eq('done', false);
      if (assigneeId !== undefined) query = query.eq('assignee_id', assigneeId).eq('is_client_commitment', false);
      return unwrap(await query.order('due_date', { ascending: true, nullsFirst: false }).order('id').limit(TASK_LIST_LIMIT));
    },
  });
}

/** What clients owe us: the open client commitments, earliest due date first. They are nobody's own task, so they have a list of their own. */
export function clientCommitmentsQuery() {
  return queryOptions({
    queryKey: listKey('commitments'),
    queryFn: async (): Promise<TaskWithCompany[]> => unwrap(await supabase.from('tasks').select(TASK_COLUMNS)
      .eq('done', false).eq('is_client_commitment', true)
      .order('due_date', { ascending: true, nullsFirst: false }).order('id').limit(TASK_LIST_LIMIT)),
  });
}

/** The newest done tasks (the database keeps no time of completion). */
export function doneTasksQuery() {
  return queryOptions({
    queryKey: listKey('done'),
    queryFn: async (): Promise<TaskWithCompany[]> => unwrap(await supabase.from('tasks').select(TASK_COLUMNS)
      .eq('done', true).order('id', { ascending: false }).limit(DONE_LIST_LIMIT)),
  });
}

/** Every task of a company: open ones first, then by due date, tasks without a date last. */
export function companyTasksQuery(companyId: number) {
  return queryOptions({
    queryKey: ['tasks', 'company', companyId],
    queryFn: async (): Promise<TaskWithAssignee[]> => unwrap(await supabase.from('tasks').select(`*, ${ASSIGNEE}`).eq('company_id', companyId)
      .order('done').order('due_date', { ascending: true, nullsFirst: false }).order('id')),
  });
}

/** The listed people a task can be assigned to, by name. */
export function peopleQuery() {
  return queryOptions({
    queryKey: ['profiles', 'list'],
    queryFn: async (): Promise<Person[]> => unwrap(await supabase.from('profiles').select('id, display_name').order('display_name')),
  });
}

export async function createTask(input: TaskInput): Promise<Task> {
  const answer = await supabase.from('tasks').insert({
    company_id: input.company_id,
    lead_id: input.lead_id ?? null,
    description: input.description.trim(),
    assignee_id: input.assignee_id,
    due_date: input.due_date ?? null,
    is_client_commitment: input.is_client_commitment ?? false,
  }).select().single();
  return unwrap(answer);
}

/** Saves changes made in the task's form. */
export async function updateTask(id: number, changes: TaskChanges): Promise<Task> {
  const { description, ...rest } = changes;
  const values = description === undefined ? rest : { ...rest, description: description.trim() };
  const answer = await supabase.from('tasks').update(values).eq('id', id).select().single();
  return unwrap(answer);
}

/** Sets or, with null, clears the due date (YYYY-MM-DD). */
export async function setTaskDueDate(id: number, dueDate: string | null): Promise<Task> {
  const answer = await supabase.from('tasks').update({ due_date: dueDate }).eq('id', id).select().single();
  return unwrap(answer);
}

/** Marks a task done, or open again. */
export async function setTaskDone(id: number, done: boolean): Promise<Task> {
  const answer = await supabase.from('tasks').update({ done }).eq('id', id).select().single();
  return unwrap(answer);
}

/** Marks several tasks done in one request; returns how many were changed (rule R-TASK-04). */
export async function markTasksDone(ids: readonly number[]): Promise<number> {
  if (ids.length === 0) return 0;
  // complete_tasks marks all of them or none (an unknown id refuses the whole request) and says how many it took.
  return unwrap(await supabase.rpc('complete_tasks', { p_ids: [...new Set(ids)] }));
}

export async function deleteTask(id: number): Promise<void> {
  const { error } = await supabase.from('tasks').delete().eq('id', id);
  throwIfError(error);
}
