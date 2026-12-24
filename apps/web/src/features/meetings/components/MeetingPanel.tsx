// The meeting panel: before the meeting its time, place, people and links, with Reschedule and Cancel; once its time
// has passed the summary form; after the summary what was said, decided and given out as tasks.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CircleSlash, Presentation } from 'lucide-react';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import {
  Badge, Button, ButtonLink, EmptyState, ExternalLink, Loaded, Notice, PropertyList, Section, SidePanel, SkeletonRows, StatusBadge, type PropertyItem,
} from '@/shared/ui/index.ts';
import { endOf, meetingDetailQuery, meetingState, type MeetingDetail } from '../api.ts';
import { AddToCalendar } from './AddToCalendar.tsx';
import { CancelMeetingDialog } from './CancelMeetingDialog.tsx';
import { ChangeMeetingDialog } from './MeetingDialog.tsx';
import { MeetingPrep } from './MeetingPrep.tsx';
import { STATE_TONES, isLink, useMeetingText } from './meetingText.ts';
import { SummaryForm } from './SummaryForm.tsx';

function Details({ meeting }: { meeting: MeetingDetail }) {
  const { t } = useI18n();
  const format = useFormat();
  const text = useMeetingText();
  const [changing, setChanging] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const state = meetingState(meeting);
  const scheduled = meeting.status === 'scheduled';
  const kind = text.kindLabel(meeting.kind);

  // The people who come are listed with their details before a meeting (MeetingPrep), so their names are not said twice.
  const listed = state === 'scheduled' && meeting.attendee_contact_ids.length > 0;
  const attendees = listed ? null : meeting.attendees ?? meeting.contact?.full_name ?? null;
  const items: PropertyItem[] = [
    { key: 'when', label: t('meetings.field.when'), value: <span className="font-medium"><bdi>{text.when(meeting.scheduled_at)}</bdi>–<bdi>{format.time(endOf(meeting))}</bdi></span> },
    ...(kind === null ? [] : [{ key: 'kind', label: t('meetings.form.kind'), value: kind }]),
    ...(meeting.location === null ? [] : [{
      key: 'where', label: t('meetings.field.where'), value: isLink(meeting.location) ? <ExternalLink href={meeting.location}>{meeting.location}</ExternalLink> : meeting.location,
    }]),
    ...(meeting.lead ? [{
      key: 'lead', label: t('meetings.field.lead'), value: <Link to={`/leads/${meeting.lead.id}`} className="font-medium text-link hover:underline"><bdi>{meeting.lead.business_need}</bdi></Link>,
    }] : []),
    ...(attendees === null ? [] : [{ key: 'with', label: t('meetings.field.attendees'), value: attendees }]),
    ...(meeting.organizer ? [{ key: 'organizer', label: t('meetings.field.organizer'), value: meeting.organizer.display_name }] : []),
  ];

  return (
    <>
      <h3 dir="auto" className="text-lg font-semibold text-fg">{meeting.title}</h3>
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {state !== 'scheduled' && <StatusBadge tone={STATE_TONES[state]}>{text.stateLabel(state)}</StatusBadge>}
        {scheduled && (
          <span className="flex flex-wrap gap-2">
            {meeting.company_id !== null && <ButtonLink size="sm" variant="primary" icon={Presentation} to={`/calls/meeting/${meeting.id}`}>{t('nav.calls')}</ButtonLink>}
            {state === 'scheduled' && <AddToCalendar meeting={meeting} />}
            <Button size="sm" variant="secondary" icon={CalendarClock} onClick={() => setChanging(true)}>{t('meetings.reschedule')}</Button>
            <Button size="sm" variant="danger" icon={CircleSlash} onClick={() => setCancelling(true)}>{t('meetings.cancelMeeting')}</Button>
          </span>
        )}
      </div>
      <PropertyList items={items} />
      {meeting.status === 'cancelled' && (
        <Notice className="mb-0">{meeting.cancel_reason ? t('meetings.cancelledBecause', { reason: meeting.cancel_reason }) : t('meetings.cancelledPlain')}</Notice>
      )}
      {state === 'scheduled' && meeting.company_id !== null && <MeetingPrep meeting={meeting} companyId={meeting.company_id} />}
      {state === 'toSummarize' && (
        <Section title={t('meetings.summary.title')}>
          <SummaryForm meeting={meeting} onSaved={() => undefined} />
        </Section>
      )}
      {meeting.status === 'done' && (
        <>
          <Section title={t('meetings.summary.what')}><p dir="auto" className="whitespace-pre-wrap text-sm text-fg">{meeting.summary}</p></Section>
          {meeting.decisions && (
            <Section title={t('meetings.summary.decisions')}>
              <ul className="list-disc ps-5 text-sm text-fg">
                {meeting.decisions.split('\n').filter((line) => line.trim() !== '').map((line, index) => (
                  <li key={index} dir="auto">{line}</li>
                ))}
              </ul>
            </Section>
          )}
          <Section title={t('meetings.summary.tasks')}>
            {meeting.tasks.length === 0 ? <p className="text-sm text-subtle">{t('meetings.summary.noTasksSaved')}</p> : (
              <ul aria-label={t('meetings.summary.tasks')} className="divide-y divide-line rounded-card border border-line">
                {meeting.tasks.map((task) => (
                  <li key={task.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                    <span dir="auto" className={`min-w-0 flex-1 ${task.done ? 'text-subtle line-through' : 'font-medium'}`}>{task.description}</span>
                    {task.is_client_commitment && <Badge tone="signal">{t('tasks.commitment')}</Badge>}
                    {task.assignee && <bdi className="text-xs text-subtle">{task.assignee.display_name}</bdi>}
                    {task.due_date && <time dateTime={task.due_date} className="tabular text-xs text-subtle">{format.date(task.due_date)}</time>}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
      <ChangeMeetingDialog meeting={changing ? meeting : null} onClose={() => setChanging(false)} />
      <CancelMeetingDialog meeting={cancelling ? meeting : null} onClose={() => setCancelling(false)} />
    </>
  );
}

interface MeetingPanelProps {
  /** The meeting on show; null closes the panel. */
  meetingId: number | null;
  onClose: () => void;
}

export function MeetingPanel({ meetingId, onClose }: MeetingPanelProps) {
  const { t } = useI18n();
  const detail = useQuery({ ...meetingDetailQuery(meetingId ?? 0), enabled: meetingId !== null });
  const company = detail.data?.company;
  return (
    <SidePanel open={meetingId !== null} onClose={onClose} title={company?.name ?? t('meetings.panel')} titleTo={company ? `/companies/${company.id}` : undefined}>
      {meetingId !== null && (
        <Loaded query={detail} skeleton={<SkeletonRows rows={6} />}>
          {(meeting) => (meeting === null
            ? <EmptyState icon={CalendarClock} title={t('meetings.notFound')}>{t('meetings.notFoundHint')}</EmptyState>
            : <Details key={meeting.id} meeting={meeting} />)}
        </Loaded>
      )}
    </SidePanel>
  );
}
