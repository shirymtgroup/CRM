// A short list of meetings for a lead or a company page: when, what, with whom and its state. A row opens the panel.

import { CalendarDays } from 'lucide-react';
import { useI18n } from '@/shared/i18n/index.ts';
import { StatusBadge } from '@/shared/ui/index.ts';
import { meetingState, type MeetingItem } from '../api.ts';
import { STATE_TONES, useMeetingText } from './meetingText.ts';

interface MeetingRowsProps {
  meetings: readonly MeetingItem[];
  /** Accessible name of the list. */
  label: string;
  onOpen: (meeting: MeetingItem) => void;
  /** Shows the company on each row (a person's list, not a company's). */
  showCompany?: boolean;
}

export function MeetingRows({ meetings, label, onOpen, showCompany = false }: MeetingRowsProps) {
  const { t } = useI18n();
  const text = useMeetingText();
  if (meetings.length === 0) return <p className="text-sm text-subtle">{t('meetings.noneHere')}</p>;
  return (
    <ul aria-label={label} className="divide-y divide-line rounded-card border border-line bg-surface">
      {meetings.map((meeting) => {
        const state = meetingState(meeting);
        const kind = text.kindLabel(meeting.kind);
        const who = meeting.attendees ?? meeting.contact?.full_name;
        return (
          <li key={meeting.id}>
            <button type="button" onClick={() => onOpen(meeting)} className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-start text-sm hover:bg-sunken">
              <CalendarDays aria-hidden="true" size={16} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span dir="auto" className="block truncate font-medium text-fg">{meeting.title}</span>
                <span className="block truncate text-xs text-subtle">
                  <bdi>{text.when(meeting.scheduled_at)}</bdi>
                  {kind && <> · {kind}</>}
                  {showCompany && meeting.company && <> · <bdi>{meeting.company.name}</bdi></>}
                  {who && <> · <bdi>{who}</bdi></>}
                </span>
              </span>
              <StatusBadge tone={STATE_TONES[state]}>{text.stateLabel(state)}</StatusBadge>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
