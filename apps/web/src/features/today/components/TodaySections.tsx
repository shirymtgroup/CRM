// The three lists of Today: Today, Overdue, Next 7 days. A row says what to do and carries the one button that does
// it; a task is a row with a checkbox.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, CalendarDays, CircleAlert, FileSearch, NotebookPen, PenLine, Send, Sun, type LucideIcon } from 'lucide-react';
import { ACTION_ICONS, actionTarget, useFlowText } from '@/features/flow/components/flowText.ts';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { Button, ButtonLink, Checkbox, CountBadge } from '@/shared/ui/index.ts';
import { TODAY_SECTIONS, personOf, type TodayItem, type TodayLists, type TodaySection } from './todayItems.ts';

const SECTIONS: Record<TodaySection, { title: StringKey; icon: LucideIcon; tone: string }> = {
  overdue: { title: 'today.overdue', icon: CircleAlert, tone: 'text-danger-fg' },
  today: { title: 'today.today', icon: Sun, tone: 'text-fg' },
  week: { title: 'today.week', icon: CalendarDays, tone: 'text-fg' },
};

const TILE = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-tile';
const TILE_TONES = { overdue: 'bg-danger-soft text-danger-fg', you: 'bg-signal-soft text-signal-fg', scheduled: 'bg-primary-soft text-primary' } as const;

/** Late rows shown before "show all": the day itself stays in sight. */
const OVERDUE_SHOWN = 6;

/** The queues that are one row each: they are worked through on their own screen. */
const QUEUES = {
  review: { to: '/review', icon: FileSearch, title: 'today.reviewRow.title', body: 'today.reviewRow.body', action: 'flowAction.do.decide' },
  drafts: { to: '/outreach?view=approve', icon: Send, title: 'today.draftsRow.title', body: 'today.draftsRow.body', action: 'today.draftsRow.do' },
  prepare: { to: '/flow?step=approved&needs=all', icon: PenLine, title: 'today.prepareRow.title', body: 'today.prepareRow.body', action: 'today.prepareRow.do' },
} as const satisfies Record<'review' | 'drafts' | 'prepare', { to: string; icon: LucideIcon; title: StringKey; body: StringKey; action: StringKey }>;

interface RowProps {
  item: TodayItem;
  section: TodaySection;
  /** The first row of the page carries the primary button. */
  first: boolean;
  /** Whose row it is, when the page shows everyone's. */
  showPerson: boolean;
  onTaskDone: (taskId: number) => void;
}

function When({ day, section }: { day: string | null; section: TodaySection }) {
  const text = useFlowText();
  if (day === null) return null;
  return <span className={`tabular shrink-0 text-xs max-md:hidden ${section === 'overdue' ? 'font-medium text-danger-fg' : 'text-subtle'}`}>{text.day(day)}</span>;
}

function Person({ item, show }: { item: TodayItem; show: boolean }) {
  const name = show ? personOf(item) : null;
  return name === null ? null : <bdi className="max-w-24 shrink-0 truncate text-xs font-medium text-muted">{name}</bdi>;
}

function Row({ item, section, first, showPerson, onTaskDone }: RowProps) {
  const { t } = useI18n();
  const format = useFormat();
  const text = useFlowText();
  const row = 'flex min-h-[52px] items-center gap-3 px-3 py-2';

  if (item.kind === 'task') {
    const { task } = item;
    return (
      <li className={row}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center">
          <Checkbox data-today-row checked={false} aria-label={t('today.task.done', { task: task.description })} onChange={() => onTaskDone(task.id)} />
        </span>
        <span className="min-w-0 flex-1">
          <span dir="auto" className="block truncate text-sm font-medium text-fg">{task.description}</span>
          {task.company && <Link to={`/companies/${task.company.id}`} dir="auto" className="block truncate text-xs text-subtle hover:text-fg">{task.company.name}</Link>}
        </span>
        <Person item={item} show={showPerson} />
        <When day={item.day} section={section} />
      </li>
    );
  }

  if (item.kind === 'meeting') {
    const { meeting, toSummarize } = item;
    const Icon = toSummarize ? NotebookPen : CalendarClock;
    const target = `/meetings?meeting=${meeting.id}`;
    return (
      <li className={row}>
        <span className={`${TILE} ${TILE_TONES[section === 'overdue' ? 'overdue' : toSummarize ? 'you' : 'scheduled']}`}><Icon aria-hidden="true" size={16} /></span>
        <Link data-today-row to={target} className="min-w-0 flex-1">
          <bdi className="block truncate text-sm font-semibold text-fg">{meeting.company?.name ?? meeting.title}</bdi>
          <span className="block truncate text-xs text-muted">
            {toSummarize ? t('flowAction.summarize') : t('meetings.todayRow', { time: format.time(meeting.scheduled_at) })}
            {meeting.company && <> · <bdi>{meeting.title}</bdi></>}
          </span>
        </Link>
        <Person item={item} show={showPerson} />
        <When day={item.day} section={section} />
        {toSummarize && <ButtonLink to={target} size="sm" variant={first ? 'primary' : 'secondary'}>{t('flowAction.do.summarize')}</ButtonLink>}
        {!toSummarize && meeting.company && <ButtonLink to={`/calls/meeting/${meeting.id}`} size="sm">{t('nav.calls')}</ButtonLink>}
      </li>
    );
  }

  if (item.kind === 'review' || item.kind === 'drafts' || item.kind === 'prepare') {
    const { to, icon: Icon, title, body, action } = QUEUES[item.kind];
    return (
      <li className={row}>
        <span className={`${TILE} ${TILE_TONES.you}`}><Icon aria-hidden="true" size={16} /></span>
        <Link data-today-row to={to} className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-fg">{t(title)}</span>
          <span className="block truncate text-xs text-muted">{t(body, { count: item.count })}</span>
        </Link>
        <ButtonLink to={to} size="sm" variant={first ? 'primary' : 'secondary'}>{t(action)}</ButtonLink>
      </li>
    );
  }

  const { card } = item;
  const Icon = ACTION_ICONS[card.flow.next.kind];
  const doLabel = text.doLabel(card);
  // The day of a coming meeting is beside the row, so the line says the hour.
  const { kind, at } = card.flow.next;
  const meetingAt = kind === 'meeting_upcoming' && typeof at === 'string' ? at : null;
  const tone = section === 'overdue' ? 'overdue' : doLabel === null ? 'scheduled' : 'you';
  return (
    <li className={row}>
      <span className={`${TILE} ${TILE_TONES[tone]}`}><Icon aria-hidden="true" size={16} /></span>
      <Link data-today-row to={`/leads/${card.id}`} className="min-w-0 flex-1">
        <bdi className="block truncate text-sm font-semibold text-fg">{card.company_name}</bdi>
        <span className="block truncate text-xs text-muted">
          {meetingAt === null ? text.actionLabel(card) : t('meetings.todayRow', { time: format.time(meetingAt) })}
          {card.contact && <> · <bdi>{card.contact.full_name}</bdi></>}
        </span>
      </Link>
      <Person item={item} show={showPerson} />
      <When day={item.day} section={section} />
      {doLabel !== null && <ButtonLink to={actionTarget(card)} size="sm" variant={first ? 'primary' : 'secondary'}>{doLabel}</ButtonLink>}
      {meetingAt !== null && <ButtonLink to={`/calls/meeting/${card.flow.next.meeting_id}`} size="sm">{t('nav.calls')}</ButtonLink>}
    </li>
  );
}

interface TodaySectionsProps {
  lists: TodayLists;
  showPerson: boolean;
  onTaskDone: (taskId: number) => void;
}

export function TodaySections({ lists, showPerson, onTaskDone }: TodaySectionsProps) {
  const { t } = useI18n();
  const [allOverdue, setAllOverdue] = useState(false);
  const firstKey = TODAY_SECTIONS.flatMap((section) => lists[section]).find((item) => item.kind !== 'task')?.key;
  return (
    <>
      {TODAY_SECTIONS.filter((section) => lists[section].length > 0).map((section) => {
        const { title, icon: Icon, tone } = SECTIONS[section];
        const items = lists[section];
        const cut = section === 'overdue' && !allOverdue && items.length > OVERDUE_SHOWN;
        return (
          <section key={section} aria-labelledby={`today-${section}`}>
            <div className={`mb-2.5 flex min-h-7 items-center gap-2 ${tone}`}>
              <Icon aria-hidden="true" size={16} />
              <h2 id={`today-${section}`} className="text-sm font-semibold">{t(title)}</h2>
              <CountBadge tone="quiet" count={items.length} label={t('today.sectionCount', { count: items.length })} />
            </div>
            <ul className="divide-y divide-line rounded-card border border-line bg-surface">
              {(cut ? items.slice(0, OVERDUE_SHOWN) : items).map((item) => <Row key={item.key} item={item} section={section} first={item.key === firstKey} showPerson={showPerson} onTaskDone={onTaskDone} />)}
            </ul>
            {cut && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAllOverdue(true)}>{t('today.showAllOverdue', { count: items.length })}</Button>}
          </section>
        );
      })}
    </>
  );
}
