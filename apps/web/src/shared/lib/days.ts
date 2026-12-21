// Calendar days as text (YYYY-MM-DD), which sorts and compares as it is. Due dates and come-back dates are UTC days,
// as the database stores and compares them; a meeting is grouped by the day the person sees on their clock.

export const DAY_MS = 86_400_000;

/** Today as a UTC day. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** The UTC day of a date or a date-time. */
export function dayOf(value: string): string {
  return value.length === 10 ? value : new Date(value).toISOString().slice(0, 10);
}

/** The day a moment falls on where the person is. */
export function localDay(value: string | number | Date): string {
  const at = new Date(value);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

/** The day `days` after `day`. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** How many days `to` is after `from` (both days). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Whole days from a moment until now, never negative. */
export function daysSince(moment: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((now - Date.parse(moment)) / DAY_MS));
}
