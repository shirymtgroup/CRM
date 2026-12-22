// Puts a meeting in the person's own calendar: a file for any calendar, or Google Calendar with the fields filled in.

import { CalendarArrowDown, CalendarPlus2, SquareArrowOutUpRight } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { downloadText } from '@/shared/lib/download.ts';
import { Menu, buttonClasses } from '@/shared/ui/index.ts';
import type { MeetingItem } from '../api.ts';
import { calendarFile, googleCalendarLink } from '../calendarFile.ts';

export function AddToCalendar({ meeting }: { meeting: MeetingItem }) {
  const { t } = useI18n();
  const link = `${window.location.origin}/meetings?meeting=${meeting.id}`;
  return (
    <Menu
      label={t('meetings.calendar.add')}
      align="end"
      trigger={(props) => (
        <button type="button" {...props} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
          <CalendarPlus2 aria-hidden="true" size={14} />{t('meetings.calendar.add')}
        </button>
      )}
      items={[
        { key: 'google', label: t('meetings.calendar.google'), icon: SquareArrowOutUpRight, onSelect: () => { window.open(googleCalendarLink(meeting, link), '_blank', 'noopener,noreferrer'); } },
        { key: 'file', label: t('meetings.calendar.file'), icon: CalendarArrowDown, onSelect: () => downloadText(`meeting-${meeting.id}.ics`, calendarFile(meeting, link), 'text/calendar') },
      ]}
    />
  );
}
