// The lists of Today: Today, Overdue, Time to check, Next 7 days. A row says what to do and carries the one button that does
// it; a task is a row with a checkbox.

import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, CalendarDays, ChevronDown, CircleAlert, FileSearch, ListChecks, NotebookPen, PenLine, Send, Sun, type LucideIcon } from 'lucide-react';
import { ACTION_ICONS, actionTarget, nextDayOf, useFlowText } from '@/features/flow/components/flowText.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { useFormat, useI18n, type StringKey } from '@/shared/i18n/index.ts';
import { Button, ButtonLink, Checkbox, CountBadge } from '@/shared/ui/index.ts';
import { TODAY_SECTIONS, personOf, type TodayItem, type TodayLists, type TodaySection } from './todayItems.ts';

const SECTIONS: Record<TodaySection, { title: StringKey; icon: LucideIcon; tone: string }> = {
  overdue: { title: 'today.overdue', icon: CircleAlert, tone: 'text-danger-fg' },
  today: { title: 'today.today', icon: Sun, tone: 'text-fg' },
  check: { title: 'today.check', icon: ListChecks, tone: 'text-fg' },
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
  /** The one person whose day it is; null when it is everyone's. */
  ownerId: string | null;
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

/** What the leads of a row are: funds, companies or both. */
function checkCountKey(cards: readonly LeadFlowBoardCard[]): StringKey {
  const funds = cards.filter((card) => card.company_kind === 'fund').length;
  return funds === 0 ? 'today.check.companies' : funds === cards.length ? 'today.check.funds' : 'today.check.mixed';
}

/** Many leads with the same step: one line, which opens to the leads themselves. */
function CheckRow({ item, ...rest }: RowProps & { item: Extract<TodayItem, { kind: 'check' }> }) {
  const { t } = useI18n();
  const text = useFlowText();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [card] = item.cards;
  if (card === undefined) return null;
  const Icon = ACTION_ICONS[card.flow.next.kind];
  return (
    <li>
      <button type="button" data-today-row aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}
        className="flex min-h-[52px] w-full items-center gap-3 px-3 py-2 text-start hover:bg-hover">
        <span className={`${TILE} ${TILE_TONES.scheduled}`}><Icon aria-hidden="true" size={16} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-fg">{text.actionLabel(card)}</span>
          <span className="block truncate text-xs text-muted">{t(checkCountKey(item.cards), { count: item.count })}</span>
        </span>
        <Person item={item} show={rest.showPerson} />
        <ChevronDown aria-hidden="true" size={16} className={`shrink-0 text-subtle transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <ul id={listId} hidden={!open} className="divide-y divide-line border-t border-line bg-sunken">
        {open && item.cards.map((each) => (
          <Row key={each.id} {...rest} first={false} showPerson={false} item={{ kind: 'card', key: `card-${each.id}`, day: nextDayOf(each), card: each }} />
        ))}
      </ul>
    </li>
  );
}

function Row({ item, section, first, showPerson, ownerId, onTaskDone }: RowProps) {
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
      </li>
    );
  }

  if (item.kind === 'review' || item.kind === 'drafts' || item.kind === 'prepare') {
    const { to: queue, icon: Icon, title, body, action } = QUEUES[item.kind];
    // The Lead flow opens on everyone's leads, so a count of one person's leads asks for theirs.
    const to = item.kind === 'prepare' && ownerId !== null ? `${queue}&owner=${ownerId}` : queue;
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

  if (item.kind === 'check') return <CheckRow item={item} section={section} first={first} showPerson={showPerson} ownerId={ownerId} onTaskDone={onTaskDone} />;

  const { card } = item;
  const Icon = ACTION_ICONS[card.flow.next.kind];
  const doLabel = text.doLabel(card);
  // The day of a coming meeting is beside the row, so the line says the hour.
  const { kind, at } = card.flow.next;
  const meetingAt = kind === 'meeting_upcoming' && typeof at === 'string' ? at : null;
  const tone = section === 'overdue' ? 'overdue' : section === 'check' || doLabel === null ? 'scheduled' : 'you';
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
    </li>
  );
}

interface TodaySectionsProps {
  lists: TodayLists;
  /** The one person whose day it is; null for everyone's, where each row names its person. */
  ownerId: string | null;
  onTaskDone: (taskId: number) => void;
}

export function TodaySections({ lists, ownerId, onTaskDone }: TodaySectionsProps) {
  const { t } = useI18n();
  const [allOverdue, setAllOverdue] = useState(false);
  const firstKey = TODAY_SECTIONS.flatMap((section) => lists[section]).find((item) => item.kind !== 'task' && item.kind !== 'check')?.key;
  return (
    <>
      {TODAY_SECTIONS.filter((section) => lists[section].length > 0).map((section) => {
        const { title, icon: Icon, tone } = SECTIONS[section];
        const items = lists[section];
        const count = items.reduce((sum, item) => sum + (item.kind === 'check' ? item.count : 1), 0);
        const cut = section === 'overdue' && !allOverdue && items.length > OVERDUE_SHOWN;
        return (
          <section key={section} aria-labelledby={`today-${section}`}>
            <div className={`mb-2.5 flex min-h-7 items-center gap-2 ${tone}`}>
              <Icon aria-hidden="true" size={16} />
              <h2 id={`today-${section}`} className="text-sm font-semibold">{t(title)}</h2>
              <CountBadge tone="quiet" count={count} label={t('today.sectionCount', { count })} />
            </div>
            <ul className="divide-y divide-line rounded-card border border-line bg-surface">
              {(cut ? items.slice(0, OVERDUE_SHOWN) : items).map((item) => <Row key={item.key} item={item} section={section} first={item.key === firstKey} showPerson={ownerId === null} ownerId={ownerId} onTaskDone={onTaskDone} />)}
            </ul>
            {cut && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAllOverdue(true)}>{t('today.showAllOverdue', { count: items.length })}</Button>}
          </section>
        );
      })}
    </>
  );
}
