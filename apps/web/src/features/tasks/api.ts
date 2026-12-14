// Every read and write of tasks.

import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/shared/supabase/client.ts';
import { throwIfError, unwrap } from '@/shared/supabase/index.ts';
import type { Tables } from '@/shared/supabase/index.ts';

export const TASK_LIST_LIMIT = 500;

export type Task = Tables<'tasks'>;
export type Person = Pick<Tables<'profiles'>, 'id' | 'display_name'>;
/** A task with the name of the person it is assigned to. */
export type TaskWithAssignee = Task & { assignee: Person | null };
export type TaskWithCompany = TaskWithAssignee & { company: Pick<Tables<'companies'>, 'id' | 'name'> | null };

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
  is_client_commitment?: boolean;
}

const ASSIGNEE = 'assignee:profiles(id, display_name)';
export const TASK_COLUMNS = `*, company:companies(id, name), ${ASSIGNEE}`;

/** Today's date in UTC as YYYY-MM-DD, the form `due_date` is stored in. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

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
    queryKey: ['tasks', 'open', { assigneeId: assigneeId ?? null }],
    queryFn: async (): Promise<TaskWithCompany[]> => {
      let query = supabase.from('tasks').select(TASK_COLUMNS).eq('done', false);
      if (assigneeId !== undefined) query = query.eq('assignee_id', assigneeId).eq('is_client_commitment', false);
      return unwrap(await query.order('due_date', { ascending: true, nullsFirst: false }).order('id').limit(TASK_LIST_LIMIT));
    },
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
