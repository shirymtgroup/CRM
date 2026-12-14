// The words and tones of a meeting's state, and its time in words, shared by the Meetings screen, the panel and the
// lead and company pages.

import { useMemo } from 'react';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import type { Tone } from '@/shared/ui/index.ts';
import { localDay, type MeetingState } from '../api.ts';

export const STATE_TONES: Record<MeetingState, Tone> = { scheduled: 'info', toSummarize: 'signal', done: 'success', cancelled: 'neutral' };
const STATE_KEYS: Record<MeetingState, StringKey> = {
  scheduled: 'meetings.state.scheduled', toSummarize: 'meetings.state.toSummarize', done: 'meetings.state.done', cancelled: 'meetings.state.cancelled',
};

const DAY_MS = 86_400_000;

/** Whole days from `today` to `day` (both local YYYY-MM-DD). */
function daysBetween(today: string, day: string): number {
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
}

export interface MeetingText {
  stateLabel: (state: MeetingState) => string;
  /** "Today", "Tomorrow", "Yesterday" or the long date of a local day. */
  dayLabel: (day: string) => string;
  /** "Tomorrow 10:30", or the date and the time. */
  when: (at: string) => string;
}

export function useMeetingText(now: Date = new Date()): MeetingText {
  const { t } = useI18n();
  const format = useFormat();
  const today = localDay(now);
  return useMemo(() => {
    const dayLabel = (day: string) => {
      const distance = daysBetween(today, day);
      if (distance === 0) return t('meetings.day.today');
      if (distance === 1) return t('meetings.day.tomorrow');
      if (distance === -1) return t('meetings.day.yesterday');
      return format.longDate(`${day}T12:00:00`);
    };
    return {
      stateLabel: (state) => t(STATE_KEYS[state]),
      dayLabel,
      when: (at) => {
        const distance = Math.abs(daysBetween(today, localDay(at)));
        return distance <= 1 ? `${dayLabel(localDay(at))} ${format.time(at)}` : format.dateTime(at);
      },
    };
  }, [t, format, today]);
}

/** A place that is a web address opens as a link. */
export function isLink(location: string): boolean {
  return /^https?:\/\/\S+$/i.test(location.trim());
}
