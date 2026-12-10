// A short list of tasks with a checkbox each. Marking one done (or open again) can be undone from the toast.

import { CircleAlert, Trash2 } from 'lucide-react';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { Badge, Checkbox, IconButton, useConfirm, useToast } from '@/shared/ui/index.ts';
import { deleteTask, isOverdue, setTaskDone, type TaskWithAssignee } from '../api.ts';

interface TaskListProps {
  tasks: readonly TaskWithAssignee[];
  /** Accessible name of the list. */
  label: string;
  /** Shown when there are no tasks. */
  empty: string;
}

const INVALIDATES = [['tasks']] as const;

export function TaskList({ tasks, label, empty }: TaskListProps) {
  const { t } = useI18n();
  const format = useFormat();
  const toast = useToast();
  const confirm = useConfirm();
  const toggle = useAction(setTaskDone, { invalidates: INVALIDATES });
  const remove = useAction(async (id: number) => { await deleteTask(id); return true; }, { invalidates: INVALIDATES });

  async function setDone(task: TaskWithAssignee, done: boolean, undoable: boolean) {
    const saved = await toggle.run(task.id, done);
    if (!saved) {
      toast({ tone: 'error', title: t('tasks.saveFailed') });
      return;
    }
    if (undoable) {
      toast({
        tone: 'success',
        title: done ? t('tasks.markedDone') : t('tasks.markedOpen'),
        action: { label: t('tasks.undo'), onClick: () => { void setDone(task, !done, false); } },
      });
    }
  }

  async function removeTask(task: TaskWithAssignee) {
    const sure = await confirm({ title: t('tasks.deleteTitle'), body: task.description, confirmLabel: t('tasks.delete'), tone: 'danger' });
    if (!sure) return;
    if (!(await remove.run(task.id))) toast({ tone: 'error', title: t('tasks.saveFailed') });
  }

  if (tasks.length === 0) return <p className="text-sm text-subtle">{empty}</p>;
  return (
    <ul aria-label={label} className="divide-y divide-line rounded-card border border-line">
      {tasks.map((task) => {
        const overdue = isOverdue(task);
        return (
          <li key={task.id} className="group flex min-h-11 items-center gap-2.5 px-3 py-1.5 text-sm">
            <Checkbox
              aria-label={t(task.done ? 'tasks.markOpen' : 'tasks.markDone', { task: task.description })}
              checked={task.done}
              disabled={toggle.busy}
              onChange={(event) => { void setDone(task, event.target.checked, true); }}
            />
            <div className="min-w-0 flex-1">
              <span dir="auto" className={`block [overflow-wrap:anywhere] ${task.done ? 'text-subtle line-through' : 'font-medium text-fg'}`}>{task.description}</span>
              {task.assignee && <span className="text-xs text-subtle"><bdi>{task.assignee.display_name}</bdi></span>}
            </div>
            {task.is_client_commitment && <Badge tone="signal">{t('tasks.commitment')}</Badge>}
            {task.due_date && (
              <span className={`tabular flex shrink-0 items-center gap-1 text-xs ${overdue ? 'font-semibold text-danger-fg' : 'text-subtle'}`}>
                {overdue && <CircleAlert aria-hidden="true" size={13} />}
                {overdue && <span className="sr-only">{t('tasks.overdue')}</span>}
                <time dateTime={task.due_date}>{format.date(task.due_date)}</time>
              </span>
            )}
            <IconButton icon={Trash2} size="sm" label={t('tasks.deleteNamed', { task: task.description })} onClick={() => { void removeTask(task); }} />
          </li>
        );
      })}
    </ul>
  );
}
