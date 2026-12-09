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
    number: (value: Optional<number>) => (value === null || value === undefined ? EMPTY : new Intl.NumberFormat(locale).format(value)),
  };
}

export type Format = ReturnType<typeof createFormat>;

export function useFormat(): Format {
  const { language } = useI18n();
  return useMemo(() => createFormat(localeOf(language)), [language]);
}
