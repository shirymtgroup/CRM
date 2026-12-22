// When a task is due, in the groups the Tasks screen shows. Pure. Days are UTC days, as due dates are stored (R-TASK-06).

import { addDays } from '@/shared/lib/days.ts';
import type { Task } from './api.ts';

export const TASK_GROUPS = ['overdue', 'today', 'week', 'later', 'none'] as const;
export type TaskGroup = (typeof TASK_GROUPS)[number];
/** "Next 7 days", as on Today. */
export const WEEK_DAYS = 7;

export function taskGroupOf(task: Pick<Task, 'due_date'>, today: string): TaskGroup {
  if (task.due_date === null) return 'none';
  if (task.due_date < today) return 'overdue';
  if (task.due_date === today) return 'today';
  return task.due_date <= addDays(today, WEEK_DAYS) ? 'week' : 'later';
}

/** The groups that have tasks, in order; inside a group the tasks keep their order. */
export function groupTasks<Item extends Pick<Task, 'due_date'>>(tasks: readonly Item[], today: string): { group: TaskGroup; tasks: Item[] }[] {
  return TASK_GROUPS.map((group) => ({ group, tasks: tasks.filter((task) => taskGroupOf(task, today) === group) })).filter((entry) => entry.tasks.length > 0);
}

/** How many of the tasks are due today or late: the number beside Tasks in the navigation. */
export function dueNow(tasks: readonly Pick<Task, 'due_date'>[], today: string): number {
  return tasks.filter((task) => task.due_date !== null && task.due_date <= today).length;
}
