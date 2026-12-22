// Dates, times and numbers in the active language. Empty values render as a dash.

import { useMemo } from 'react';
import type { Language } from '@ymt/domain';
import { useI18n } from './I18nProvider.tsx';

const EMPTY = '—';
const MINUTE_MS = 60_000;
type DateInput = string | number | Date;
type Optional<T> = T | null | undefined;

export function localeOf(language: Language): string {
  return language === 'he' ? 'he-IL' : 'en-GB';
}

export function createFormat(locale: string) {
  return {
    date: (value: Optional<DateInput>) => (value ? new Date(value).toLocaleDateString(locale) : EMPTY),
    longDate: (value: DateInput) => new Date(value).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
    relative: (value: DateInput) => {
      const minutes = Math.round((new Date(value).getTime() - Date.now()) / MINUTE_MS);
      const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
      if (Math.abs(minutes) < 60) return formatter.format(minutes, 'minute');
      if (Math.abs(minutes) < 60 * 24) return formatter.format(Math.round(minutes / 60), 'hour');
      return formatter.format(Math.round(minutes / (60 * 24)), 'day');
    },
    time: (value: DateInput) => new Date(value).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    dateTime: (value: Optional<DateInput>) => (value ? new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : EMPTY),
    usd: (value: Optional<number>) => (value === null || value === undefined
      ? EMPTY
      : new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value)),
    /** Short, for a chart or a tile: "US$12k". */
    usdShort: (value: number) => new Intl.NumberFormat(locale, {
      style: 'currency', currency: 'USD', notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 1,
    }).format(value),
    percent: (value: number) => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(value),
    number: (value: Optional<number>) => (value === null || value === undefined ? EMPTY : new Intl.NumberFormat(locale).format(value)),
  };
}

export type Format = ReturnType<typeof createFormat>;

/**
 * A day (YYYY-MM-DD) in the short form of DESIGN.md: numeric in Hebrew ("5.12"), the short month in English ("5 Dec");
 * with the year only when it is not this year ("20.1.27", "20 Jan 2027").
 */
export function shortDay(day: string, language: Language, thisYear: string = new Date().toISOString().slice(0, 4)): string {
  const [year = '', month = '', date = ''] = day.split('-');
  const sameYear = year === thisYear;
  if (language === 'he') return `${Number(date)}.${Number(month)}${sameYear ? '' : `.${year.slice(2)}`}`;
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric', timeZone: 'UTC' });
}

export function useFormat(): Format {
  const { language } = useI18n();
  return useMemo(() => createFormat(localeOf(language)), [language]);
}
