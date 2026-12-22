import { describe, expect, it } from 'vitest';
import { addDays, dayOf, daysBetween, daysSince, localDay, todayUtc } from './days.ts';

describe('days', () => {
  it('today and the day of a moment are UTC days', () => {
    expect(todayUtc(new Date('2026-12-09T23:30:00.000Z'))).toBe('2026-12-09');
    expect(todayUtc(new Date('2026-12-10T01:30:00+03:00'))).toBe('2026-12-09');
    expect(dayOf('2026-12-05')).toBe('2026-12-05');
    expect(dayOf('2026-12-05T23:30:00.000Z')).toBe('2026-12-05');
  });

  it('the local day is the one on the clock here', () => {
    expect(localDay(new Date(2026, 11, 5, 0, 30))).toBe('2026-12-05');
    expect(localDay(new Date(2026, 0, 31, 23, 59))).toBe('2026-01-31');
  });

  it('adds and counts days over a month, a year and a leap day', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(daysBetween('2026-12-28', '2027-01-04')).toBe(7);
    expect(daysBetween('2026-12-14', '2026-12-13')).toBe(-1);
  });

  it('counts whole days until now, never below zero', () => {
    const now = Date.parse('2026-12-10T09:00:00Z');
    expect(daysSince('2026-12-08T10:00:00Z', now)).toBe(1);
    expect(daysSince('2026-12-11T09:00:00Z', now)).toBe(0);
  });
});
