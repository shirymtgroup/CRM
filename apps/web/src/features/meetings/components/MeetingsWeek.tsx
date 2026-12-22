// The week of the Meetings screen: reads the week's meetings and the open tasks, and opens a task to edit.

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useProfile } from '@/features/auth/index.ts';
import { TaskDialog } from '@/features/tasks/components/TaskDialog.tsx';
import { openTasksQuery, type TaskWithCompany } from '@/features/tasks/index.ts';
import { ErrorBox, SkeletonRows } from '@/shared/ui/index.ts';
import { weekMeetingsQuery } from '../api.ts';
import { WeekCalendar, type WeekCalendarProps } from './WeekCalendar.tsx';

const NO_TASKS: readonly TaskWithCompany[] = [];

interface MeetingsWeekProps extends Pick<WeekCalendarProps, 'start' | 'onOpen' | 'onSlot'> {
  /** Only the person's own meetings and tasks. */
  mine: boolean;
}

export function MeetingsWeek({ start, mine, onOpen, onSlot }: MeetingsWeekProps) {
  const profile = useProfile();
  const [editing, setEditing] = useState<TaskWithCompany | null>(null);
  // The week before stays on show while the next one is read.
  const meetings = useQuery({ ...weekMeetingsQuery({ start, mine, userId: profile.id }), placeholderData: keepPreviousData });
  const tasks = useQuery(openTasksQuery(mine ? { assigneeId: profile.id } : {}));
  const error = meetings.error ?? tasks.error;
  return (
    <>
      {error && <div className="p-3 pb-0"><ErrorBox message={error.message} onRetry={() => { void meetings.refetch(); void tasks.refetch(); }} /></div>}
      {meetings.data === undefined
        ? !meetings.error && <SkeletonRows rows={8} />
        : <WeekCalendar start={start} meetings={meetings.data} tasks={tasks.data ?? NO_TASKS} onOpen={onOpen} onTask={setEditing} onSlot={onSlot} />}
      <TaskDialog mode={editing ? { kind: 'edit', task: editing } : null} onClose={() => setEditing(null)} />
    </>
  );
}
