import { describe, expect, it } from 'vitest';
import { placeDay, readDay, shownHours, weekDays, weekStartOf } from './week.ts';

/** A meeting at a local time, as the calendar draws it. */
const at = (id: number, local: string, duration_minutes = 60) => ({ id, scheduled_at: new Date(local).toISOString(), duration_minutes });
const places = (meetings: ReturnType<typeof at>[], day = '2026-12-14') => placeDay(meetings, day).map(({ meeting, from, to, lane, lanes }) => [meeting.id, from, to, lane, lanes]);

describe('the days of a week', () => {
  it('a week starts on Sunday', () => {
    expect(weekStartOf('2026-12-13')).toBe('2026-12-13');
    expect(weekStartOf('2026-12-14')).toBe('2026-12-13');
    expect(weekStartOf('2026-12-19')).toBe('2026-12-13');
    expect(weekStartOf('2027-01-01')).toBe('2026-12-27');
    expect(weekDays('2026-12-27').at(-1)).toBe('2027-01-02');
  });

  it('reads a day from the address, and nothing else', () => {
    expect(readDay('2026-12-14')).toBe('2026-12-14');
    for (const wrong of [null, '', 'today', '2026-13-01', '2026-02-31', '2026-12-14T10:00']) expect(readDay(wrong)).toBeUndefined();
  });
});

describe('placing meetings in a day', () => {
  it('gives the minutes from midnight, earliest first, and leaves out other days', () => {
    expect(places([at(2, '2026-12-14T13:30', 45), at(1, '2026-12-14T09:00'), at(3, '2026-12-15T09:00')])).toEqual([[1, 540, 600, 0, 1], [2, 810, 855, 0, 1]]);
  });

  it('puts overlapping meetings side by side, and starts again after a gap', () => {
    expect(places([
      at(1, '2026-12-14T09:00', 120), at(2, '2026-12-14T09:30', 30), at(3, '2026-12-14T10:00', 60), at(4, '2026-12-14T11:00', 60),
    ])).toEqual([[1, 540, 660, 0, 2], [2, 570, 600, 1, 2], [3, 600, 660, 1, 2], [4, 660, 720, 0, 1]]);
  });

  it('draws a very short meeting half an hour long, so it can be read', () => {
    expect(places([at(1, '2026-12-14T09:00', 5)])).toEqual([[1, 540, 570, 0, 1]]);
  });

  it('cuts a meeting past midnight and goes on the next day', () => {
    const late = [at(1, '2026-12-14T23:00', 120)];
    expect(places(late)).toEqual([[1, 1380, 1440, 0, 1]]);
    expect(places(late, '2026-12-15')).toEqual([[1, 0, 60, 0, 1]]);
    // One that ends at midnight sharp is not on the next day.
    expect(places([at(1, '2026-12-14T23:00', 60)], '2026-12-15')).toEqual([]);
  });

  it('shows the working day, wider when a meeting needs it', () => {
    expect(shownHours([[]])).toEqual({ first: 8, last: 19 });
    expect(shownHours([[{ from: 6 * 60 + 30, to: 7 * 60 }], [{ from: 20 * 60, to: 21 * 60 + 15 }]])).toEqual({ first: 6, last: 22 });
  });
});
