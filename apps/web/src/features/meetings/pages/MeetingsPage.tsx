// Meetings: upcoming, waiting for a summary and past, grouped by day, the person's own or everyone's. A row opens the
// meeting panel (?meeting=<id>): its details, or the summary form when its time has passed. The view, the filter and
// the open meeting live in the address.

import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, CalendarX, NotebookPen, SearchX } from 'lucide-react';
import { useProfile } from '@/features/auth/index.ts';
import { useFormat, useI18n } from '@/shared/i18n/index.ts';
import { localDay } from '@/shared/lib/days.ts';
import { useAddressSwitch } from '@/shared/lib/useAddressSwitch.ts';
import {
  Button, DataTable, EmptyState, FilterBar, Notice, PageBody, PageHeader, SearchField, SegmentedControl, StatusBadge, useHotkeys, type DataColumn,
} from '@/shared/ui/index.ts';
import {
  MEETING_LIST_LIMIT, isMeetingView, meetingState, meetingsQuery, toSummarizeCountQuery, type MeetingItem, type MeetingView,
} from '../api.ts';
import { MeetingPanel } from '../components/MeetingPanel.tsx';
import { ScheduleMeetingDialog, type ScheduleFrom } from '../components/MeetingDialog.tsx';
import { STATE_TONES, isLink, useMeetingText } from '../components/meetingText.ts';

const NO_MEETINGS: readonly MeetingItem[] = [];
const ANYWHERE: ScheduleFrom = { kind: 'anywhere' };

/** The words a search looks in: title, company, people and place. */
function matches(meeting: MeetingItem, query: string): boolean {
  const term = query.trim().toLocaleLowerCase();
  if (term === '') return true;
  return [meeting.title, meeting.company?.name, meeting.attendees, meeting.contact?.full_name, meeting.location]
    .some((value) => value?.toLocaleLowerCase().includes(term));
}

export function MeetingsPage() {
  const { t } = useI18n();
  const format = useFormat();
  const text = useMeetingText();
  const profile = useProfile();
  const [params, setParams] = useSearchParams();
  const [scheduling, setScheduling] = useAddressSwitch('new');

  const viewParam = params.get('view');
  const view: MeetingView = isMeetingView(viewParam) ? viewParam : 'upcoming';
  const mine = params.get('who') !== 'all';
  const query = params.get('q') ?? '';
  const openId = Number(params.get('meeting'));

  const list = useQuery(meetingsQuery({ view, mine, userId: profile.id }));
  const toSummarize = useQuery(toSummarizeCountQuery(profile.id));
  const meetings = list.data ?? NO_MEETINGS;
  const visible = useMemo(() => meetings.filter((meeting) => matches(meeting, query)), [meetings, query]);

  function change(changes: Record<string, string | null>) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      return next;
    }, { replace: true });
  }

  useHotkeys({
    n: () => setScheduling(true),
  });

  const columns: DataColumn<MeetingItem>[] = [
    {
      key: 'when',
      label: t('meetings.col.when'),
      width: '96px',
      render: (meeting) => <span className="tabular font-medium">{format.time(meeting.scheduled_at)}</span>,
    },
    {
      key: 'what',
      label: t('meetings.col.what'),
      render: (meeting) => (
        <span className="block min-w-0">
          <bdi className="block truncate font-semibold text-fg">{meeting.company?.name ?? t('meetings.noCompany')}</bdi>
          <bdi className="block truncate text-xs text-subtle">{meeting.title}</bdi>
        </span>
      ),
    },
    { key: 'with', label: t('meetings.col.with'), width: '22%', priority: 2, render: (meeting) => meeting.attendees ?? meeting.contact?.full_name ?? null },
    {
      key: 'where',
      label: t('meetings.col.where'),
      width: '16%',
      priority: 3,
      render: (meeting) => (meeting.location === null ? null : isLink(meeting.location) ? t('meetings.online') : <bdi className="truncate">{meeting.location}</bdi>),
    },
    {
      key: 'state',
      label: t('meetings.col.state'),
      width: '150px',
      priority: 2,
      render: (meeting) => {
        const state = meetingState(meeting);
        return <StatusBadge tone={STATE_TONES[state]}>{text.stateLabel(state)}</StatusBadge>;
      },
    },
  ];

  const emptyAll = view === 'upcoming'
    ? (
      <EmptyState icon={CalendarX} title={t('meetings.empty.upcoming')}
        action={<Button icon={CalendarPlus} onClick={() => setScheduling(true)}>{t('meetings.schedule')}</Button>}>
        {mine ? t('meetings.empty.mineHint') : undefined}
      </EmptyState>
    )
    : view === 'summarize'
      ? <EmptyState icon={NotebookPen} title={t('meetings.empty.summarize')} />
      : <EmptyState icon={CalendarX} title={t('meetings.empty.past')} />;
  const empty = meetings.length === 0 ? emptyAll : <EmptyState icon={SearchX} title={t('meetings.noMatch')} />;
  const waiting = toSummarize.data ?? 0;

  return (
    <PageBody layout="flush">
      <PageHeader
        title={t('nav.meetings')}
        actions={<Button icon={CalendarPlus} kbd="N" onClick={() => setScheduling(true)}>{t('meetings.schedule')}</Button>}
      />
      <FilterBar
        end={(
          <SegmentedControl
            label={t('meetings.who')}
            value={mine ? 'mine' : 'all'}
            onChange={(next) => change({ who: next === 'all' ? 'all' : null })}
            options={[{ key: 'mine', label: t('meetings.who.mine') }, { key: 'all', label: t('meetings.who.all') }]}
          />
        )}
      >
        <SegmentedControl
          label={t('meetings.view')}
          value={view}
          onChange={(next) => change({ view: next === 'upcoming' ? null : next })}
          options={[
            { key: 'upcoming', label: t('meetings.view.upcoming') },
            { key: 'summarize', label: t('meetings.view.summarize'), count: waiting },
            { key: 'past', label: t('meetings.view.past') },
          ]}
        />
        <SearchField label={t('meetings.search')} value={query} onChange={(next) => change({ q: next })} />
      </FilterBar>
      {meetings.length >= MEETING_LIST_LIMIT && <Notice className="mx-3 mt-3 md:mx-5">{t('meetings.limit', { count: MEETING_LIST_LIMIT })}</Notice>}
      <DataTable
        caption={t('meetings.caption')}
        columns={columns}
        rows={visible}
        groupBy={(meeting) => localDay(meeting.scheduled_at)}
        groupLabel={(day, rows) => (
          <>
            {text.dayLabel(day)}
            <span className="tabular font-medium text-subtle">{rows.length}</span>
          </>
        )}
        selectedKey={openId > 0 ? openId : null}
        onRowClick={(meeting) => change({ meeting: String(meeting.id) })}
        rowActions={(meeting) => (
          <Button size="sm" variant={meetingState(meeting) === 'toSummarize' ? 'primary' : 'secondary'} onClick={() => change({ meeting: String(meeting.id) })}>
            {meetingState(meeting) === 'toSummarize' ? t('meetings.summarize') : t('meetings.details')}
          </Button>
        )}
        actionsLabel={t('meetings.col.actions')}
        empty={empty}
        loading={list.data === undefined && !list.error}
        error={list.data === undefined ? (list.error?.message ?? null) : null}
        onRetry={() => { void list.refetch(); }}
      />
      <MeetingPanel meetingId={openId > 0 ? openId : null} onClose={() => change({ meeting: null })} />
      <ScheduleMeetingDialog from={scheduling ? ANYWHERE : null} onClose={() => setScheduling(false)} onSaved={(meeting) => change({ meeting: String(meeting.id) })} />
    </PageBody>
  );
}
