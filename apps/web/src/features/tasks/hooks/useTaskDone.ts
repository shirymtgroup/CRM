// Ticking tasks in a list: the row leaves (or comes back) at once, before the database answers. The toast offers Undo;
// a refused change puts the row back as it was. Once the list was read again, what the database says counts, so a task
// that someone else opens again comes back here too.

import { useCallback, useState } from 'react';
import { useI18n } from '@/shared/i18n/index.ts';
import { useAction } from '@/shared/lib/useAction.ts';
import { useToast } from '@/shared/ui/index.ts';
import { setTaskDone, type Task } from '../api.ts';

const INVALIDATES = [['tasks'], ['leads']] as const;

export interface TaskDone {
  /** Whether the task is done, counting what was just ticked here. */
  isDone: (task: Pick<Task, 'id' | 'done'>) => boolean;
  setDone: (id: number, done: boolean) => Promise<void>;
  error: string | null;
}

interface Tick {
  done: boolean;
  /** When the database accepted it; null while it is being saved. */
  savedAt: number | null;
}

/** `readAt`: when the list was last read (`dataUpdatedAt` of its query). */
export function useTaskDone(readAt: number): TaskDone {
  const { t } = useI18n();
  const toast = useToast();
  const [ticked, setTicked] = useState<ReadonlyMap<number, Tick>>(new Map());
  const save = useCallback(async (id: number, done: boolean) => {
    const task = await setTaskDone(id, done);
    setTicked((previous) => new Map(previous).set(id, { done, savedAt: Date.now() }));
    return task;
  }, []);
  const { run, error } = useAction(save, { invalidates: INVALIDATES });

  const setDone = useCallback(async (id: number, done: boolean): Promise<void> => {
    const mark = (value: boolean | null) => setTicked((previous) => {
      const next = new Map(previous);
      if (value === null) next.delete(id);
      else next.set(id, { done: value, savedAt: null });
      return next;
    });
    const change = async (value: boolean, undoable: boolean): Promise<void> => {
      mark(value);
      if (await run(id, value) === undefined) {
        mark(null);
        toast({ tone: 'error', title: t('tasks.saveFailed') });
      } else if (undoable) {
        toast({ tone: 'success', title: value ? t('tasks.markedDone') : t('tasks.markedOpen'), action: { label: t('tasks.undo'), onClick: () => { void change(!value, false); } } });
      }
    };
    await change(done, true);
  }, [run, t, toast]);

  const isDone = useCallback((task: Pick<Task, 'id' | 'done'>) => {
    const tick = ticked.get(task.id);
    return tick !== undefined && (tick.savedAt === null || readAt <= tick.savedAt) ? tick.done : task.done;
  }, [ticked, readAt]);
  return { isDone, setDone, error };
}
