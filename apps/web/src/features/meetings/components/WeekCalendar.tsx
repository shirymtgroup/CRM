// The week of meetings: a column per day with the meetings at their hours, the tasks due above them, and a line at the
// present moment. An empty half hour schedules a meeting there. On a phone the same week is a list by day.

import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarX, Check, ClipboardList, NotebookPen, type LucideIcon } from 'lucide-react';
import type { TaskWithCompany } from '@/features/tasks/index.ts';
import { shortDay, useFormat, useI18n } from '@/shared/i18n/index.ts';
import { localDay } from '@/shared/lib/days.ts';
import { EmptyState, PHONE_QUERY, useMediaQuery } from '@/shared/ui/index.ts';
import { endOf, meetingState, type MeetingItem, type MeetingState } from '../api.ts';
import { placeDay, shownHours, weekDays, type PlacedMeeting } from '../week.ts';
import { useMeetingText } from './meetingText.ts';

const HOUR_PX = 48;
const SLOT_MINUTES = 30;
const NOW_EVERY_MS = 60_000;

/** Never by colour alone: a state other than "scheduled" has a mark, and the name of the button says it. */
const LOOK: Record<MeetingState, { box: string; icon: LucideIcon | null }> = {
  scheduled: { box: 'border-primary-line bg-primary-soft text-fg', icon: null },
  toSummarize: { box: 'border-signal-line bg-signal-soft text-signal-fg', icon: NotebookPen },
  done: { box: 'border-line bg-sunken text-muted', icon: Check },
  cancelled: { box: 'border-line bg-sunken text-subtle', icon: null },
};

const pad = (value: number) => String(value).padStart(2, '0');
const clock = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), NOW_EVERY_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Where a new meeting starts: a local day and time, as the form takes them. */
export interface MeetingSlot {
  date: string;
  time: string;
}

export interface WeekCalendarProps {
  /** The Sunday the week starts on. */
  start: string;
  meetings: readonly MeetingItem[];
  /** Open tasks; those due in the week are shown. */
  tasks: readonly TaskWithCompany[];
  onOpen: (meeting: MeetingItem) => void;
  onTask: (task: TaskWithCompany) => void;
  onSlot: (slot: MeetingSlot) => void;
}

interface Day {
  day: string;
  placed: PlacedMeeting<MeetingItem>[];
  tasks: TaskWithCompany[];
}

function useMeetingName(): (meeting: MeetingItem) => string {
  const format = useFormat();
  const text = useMeetingText();
  return (meeting) => [
    `${format.time(meeting.scheduled_at)}–${format.time(endOf(meeting))}`, meeting.company?.name, meeting.title, text.stateLabel(meetingState(meeting)),
  ].filter(Boolean).join(', ');
}

function TaskChip({ task, onTask }: { task: TaskWithCompany; onTask: WeekCalendarProps['onTask'] }) {
  return (
    <button type="button" onClick={() => onTask(task)} title={task.description}
      className="flex min-h-6 w-full items-center gap-1 rounded-control border border-line bg-surface px-1.5 text-start text-xs text-fg hover:bg-hover">
      <ClipboardList aria-hidden="true" size={12} className="shrink-0 text-subtle" /><span dir="auto" className="truncate">{task.description}</span>
    </button>
  );
}

function MeetingBlock({ placed, first, onOpen }: { placed: PlacedMeeting<MeetingItem>; first: number; onOpen: WeekCalendarProps['onOpen'] }) {
  const { t } = useI18n();
  const nameOf = useMeetingName();
  const { meeting, from, to, lane, lanes } = placed;
  const { box, icon: Icon } = LOOK[meetingState(meeting)];
  return (
    <button
      type="button"
      title={nameOf(meeting)}
      onClick={() => onOpen(meeting)}
      style={{ top: ((from - first * 60) / 60) * HOUR_PX + 1, height: ((to - from) / 60) * HOUR_PX - 2, insetInlineStart: `${(lane / lanes) * 100}%`, width: `calc(${100 / lanes}% - 3px)` }}
      className={`absolute z-10 flex flex-col overflow-hidden rounded-control border border-s-[3px] px-1.5 py-0.5 text-start text-xs leading-4 shadow-e1 transition-shadow hover:z-20 hover:shadow-e2 ${box}`}
    >
      <span className="sr-only">{nameOf(meeting)}</span>
      <span aria-hidden="true" className="flex items-center gap-1 font-semibold">
        {Icon && <Icon aria-hidden="true" size={12} className="shrink-0" />}
        <bdi className="truncate">{meeting.company?.name ?? t('meetings.noCompany')}</bdi>
      </span>
      <bdi aria-hidden="true" className="line-clamp-3 opacity-80">{meeting.title}</bdi>
    </button>
  );
}

function WeekGrid({ days, now, onOpen, onTask, onSlot }: Pick<WeekCalendarProps, 'onOpen' | 'onTask' | 'onSlot'> & { days: readonly Day[]; now: Date }) {
  const { t, language } = useI18n();
  const format = useFormat();
  const text = useMeetingText();
  const today = localDay(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const { first, last } = shownHours(days.map((day) => day.placed));
  const hours = Array.from({ length: last - first }, (_none, index) => first + index);
  const slots = Array.from({ length: (last - first) * (60 / SLOT_MINUTES) }, (_none, index) => first * 60 + index * SLOT_MINUTES);
  const weekday = useMemo(() => new Intl.DateTimeFormat(language === 'he' ? 'he-IL' : 'en-GB', { weekday: 'short', timeZone: 'UTC' }), [language]);
  const hasTasks = days.some((day) => day.tasks.length > 0);
  const columns = 'grid grid-cols-[52px_repeat(7,minmax(104px,1fr))]';

  return (
    <div className="min-w-fit">
      <div className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className={columns}>
          <span />
          {days.map(({ day }) => (
            <div key={day} aria-current={day === today ? 'date' : undefined} className={`border-s border-line px-2 py-2 text-center text-xs ${day === today ? 'font-bold text-primary' : 'text-muted'}`}>
              {weekday.format(new Date(`${day}T00:00:00Z`))} <span className="tabular">{shortDay(day, language)}</span>
            </div>
          ))}
        </div>
        {hasTasks && (
          <div className={`${columns} border-t border-line`}>
            <span className="px-1.5 py-1.5 text-end text-xs text-subtle">{t('meetings.week.due')}</span>
            {days.map(({ day, tasks }) => (
              <ul key={day} aria-label={t('meetings.week.dueOn', { day: text.dayLabel(day) })} className="flex min-w-0 flex-col gap-1 border-s border-line p-1">
                {tasks.map((task) => <li key={task.id}><TaskChip task={task} onTask={onTask} /></li>)}
              </ul>
            ))}
          </div>
        )}
      </div>
      <div className={columns}>
        <div aria-hidden="true" className="relative" style={{ height: hours.length * HOUR_PX }}>
          {hours.map((hour, index) => index > 0 && (
            <span key={hour} style={{ top: index * HOUR_PX }} className="tabular absolute end-1.5 -translate-y-1/2 text-xs text-subtle">{pad(hour)}:00</span>
          ))}
        </div>
        {days.map(({ day, placed }) => (
          <div key={day} className={`relative border-s border-line ${day === today ? 'bg-primary-soft/40' : ''}`} style={{ height: hours.length * HOUR_PX }}>
            {/* For the mouse only: the keyboard has "Schedule a meeting" (N), which asks for the date and the time. */}
            <div aria-hidden="true">
              {slots.map((minutes) => (
                <button key={minutes} type="button" tabIndex={-1} data-slot={`${day}T${clock(minutes)}`} style={{ height: (SLOT_MINUTES / 60) * HOUR_PX }}
                  className={`block w-full px-1.5 text-start text-xs text-transparent hover:bg-hover hover:text-subtle ${minutes % 60 === 0 ? 'border-t border-line' : ''}`}
                  onClick={() => onSlot({ date: day, time: clock(minutes) })}>
                  <span className="tabular">+ {clock(minutes)}</span>
                </button>
              ))}
            </div>
            <ul aria-label={format.longDate(`${day}T12:00:00`)}>
              {placed.map((item) => <li key={item.meeting.id}><MeetingBlock placed={item} first={first} onOpen={onOpen} /></li>)}
            </ul>
            {day === today && nowMinutes >= first * 60 && nowMinutes < last * 60 && (
              <div aria-hidden="true" data-now style={{ top: ((nowMinutes - first * 60) / 60) * HOUR_PX }} className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-danger" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function WeekAgenda({ days, onOpen, onTask }: Pick<WeekCalendarProps, 'onOpen' | 'onTask'> & { days: readonly Day[] }) {
  const { t } = useI18n();
  const format = useFormat();
  const text = useMeetingText();
  const nameOf = useMeetingName();
  const busy = days.filter((day) => day.placed.length + day.tasks.length > 0);
  if (busy.length === 0) return <EmptyState icon={CalendarX} title={t('meetings.week.nothing')} />;
  return (
    <div className="flex flex-col gap-5 p-3">
      {busy.map(({ day, placed, tasks }) => (
        <section key={day} aria-label={text.dayLabel(day)}>
          <h2 className="mb-1.5 text-sm font-semibold text-fg">{text.dayLabel(day)}</h2>
          <ul className="flex flex-col gap-1.5">
            {placed.map(({ meeting }) => {
              const { box, icon: Icon } = LOOK[meetingState(meeting)];
              return (
                <li key={meeting.id}>
                  <button type="button" aria-label={nameOf(meeting)} onClick={() => onOpen(meeting)} className={`flex min-h-11 w-full items-center gap-3 rounded-card border border-s-[3px] px-3 py-2 text-start text-sm ${box}`}>
                    <span className="tabular shrink-0 font-semibold">{format.time(meeting.scheduled_at)}</span>
                    <span className="min-w-0 flex-1">
                      <bdi className="block truncate font-semibold">{meeting.company?.name ?? t('meetings.noCompany')}</bdi>
                      <bdi className="block truncate text-xs">{meeting.title}</bdi>
                    </span>
                    {Icon && <Icon aria-hidden="true" size={16} className="shrink-0" />}
                  </button>
                </li>
              );
            })}
            {tasks.map((task) => <li key={`task-${task.id}`}><TaskChip task={task} onTask={onTask} /></li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function WeekCalendar({ start, meetings, tasks, onOpen, onTask, onSlot }: WeekCalendarProps) {
  const { t, language } = useI18n();
  const phone = useMediaQuery(PHONE_QUERY);
  const now = useNow();
  const box = useRef<HTMLElement>(null);
  const days = useMemo<Day[]>(
    () => weekDays(start).map((day) => ({ day, placed: placeDay(meetings, day), tasks: tasks.filter((task) => task.due_date === day) })),
    [start, meetings, tasks],
  );
  return (
    // The calendar scrolls by itself, so it takes focus: the arrow keys scroll it.
    <section ref={box} aria-label={t('meetings.week.label', { day: shortDay(start, language) })} tabIndex={phone ? undefined : 0} className="relative min-h-0 flex-1 overflow-auto">
      {phone ? <WeekAgenda days={days} onOpen={onOpen} onTask={onTask} /> : <WeekGrid days={days} now={now} onOpen={onOpen} onTask={onTask} onSlot={onSlot} />}
    </section>
  );
}
