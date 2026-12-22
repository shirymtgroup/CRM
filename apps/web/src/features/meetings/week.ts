// The week calendar as numbers: which days it shows, and where each meeting sits in its day. Meetings that overlap
// stand side by side: each gets a lane, and all the meetings of one overlapping run share the same number of lanes.

import { addDays, localDay } from '@/shared/lib/days.ts';
import { endOf, type Meeting } from './api.ts';

export const DAY_MINUTES = 24 * 60;
/** The hours always on show; a meeting outside them widens the day. */
const FIRST_HOUR = 8;
const LAST_HOUR = 19;
/** A shorter meeting is drawn this long, so its name can be read. */
const MIN_DRAWN_MINUTES = 30;

type Timed = Pick<Meeting, 'id' | 'scheduled_at' | 'duration_minutes'>;

/** The Sunday the week of a day starts on. */
export function weekStartOf(day: string): string {
  return addDays(day, -new Date(`${day}T00:00:00Z`).getUTCDay());
}

export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_none, index) => addDays(start, index));
}

/** A day from the address, or undefined when the text is not one. */
export function readDay(value: string | null): string | undefined {
  if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const at = Date.parse(`${value}T00:00:00Z`);
  // "2026-02-31" would be read as 3 March.
  return Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== value ? undefined : value;
}

const minuteOfDay = (at: Date) => at.getHours() * 60 + at.getMinutes();

export interface PlacedMeeting<Item> {
  meeting: Item;
  /** Minutes from midnight, on this day only: a meeting past midnight is cut at the day's edge and goes on the next day. */
  from: number;
  to: number;
  /** Its column among the overlapping ones, from 0, and how many there are. */
  lane: number;
  lanes: number;
}

/** The meetings of one day, earliest first, with their lanes. */
export function placeDay<Item extends Timed>(meetings: readonly Item[], day: string): PlacedMeeting<Item>[] {
  const onDay = meetings.flatMap((meeting) => {
    const start = new Date(meeting.scheduled_at);
    const end = endOf(meeting);
    const [first, last] = [localDay(start), localDay(end)];
    if (day < first || day > last) return [];
    const from = first === day ? minuteOfDay(start) : 0;
    const to = last === day ? minuteOfDay(end) : DAY_MINUTES;
    // It ended at midnight sharp: nothing of it is on this day.
    return to <= from ? [] : [{ meeting, from, to: Math.min(DAY_MINUTES, Math.max(to, from + MIN_DRAWN_MINUTES)), lane: 0, lanes: 1 }];
  }).sort((a, b) => a.from - b.from || b.to - a.to || a.meeting.id - b.meeting.id);

  let run: typeof onDay = [];
  let runEnd = 0;
  let laneEnds: number[] = [];
  const closeRun = () => { for (const placed of run) placed.lanes = laneEnds.length; };
  for (const placed of onDay) {
    if (placed.from >= runEnd) {
      closeRun();
      run = [];
      laneEnds = [];
    }
    const free = laneEnds.findIndex((end) => end <= placed.from);
    placed.lane = free === -1 ? laneEnds.length : free;
    laneEnds[placed.lane] = placed.to;
    runEnd = Math.max(runEnd, placed.to);
    run.push(placed);
  }
  closeRun();
  return onDay;
}

/** The hours a week shows: the working day, wider when a meeting starts earlier or ends later. */
export function shownHours(days: readonly (readonly Pick<PlacedMeeting<unknown>, 'from' | 'to'>[])[]): { first: number; last: number } {
  const placed = days.flat();
  return {
    first: Math.min(FIRST_HOUR, ...placed.map((item) => Math.floor(item.from / 60))),
    last: Math.max(LAST_HOUR, ...placed.map((item) => Math.ceil(item.to / 60))),
  };
}
