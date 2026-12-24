// What Today lists, built from the lead-flow board, the meetings and the open tasks, everyone's or one person's: which
// rows there are and under which heading each one goes. Pure, so the rules are tested without a screen.

import { AWAITING_REVIEW, type LeadFlowAction } from '@ymt/domain';
import { needsYou } from '@/features/flow/index.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { nextDayOf } from '@/features/flow/components/flowText.ts';
import { isMyMeeting, needsSummary, type MeetingItem } from '@/features/meetings/index.ts';
import type { TaskWithCompany } from '@/features/tasks/index.ts';
import { addDays, dayOf } from '@/shared/lib/days.ts';
import type { PendingDraft } from '../api.ts';

/** In the order of the page: the day itself comes first. `check` is what the app dated by itself, apart from what a person dated. */
export const TODAY_SECTIONS = ['today', 'overdue', 'check', 'week'] as const;
export type TodaySection = (typeof TODAY_SECTIONS)[number];
export const WEEK_DAYS = 7;

export type TodayItem =
  /** A lead whose next step is its owner's, or that has a meeting coming. `day` is null when the step has no date. */
  | { kind: 'card'; key: string; day: string | null; card: LeadFlowBoardCard }
  /** The leads of one person whose same step came due by the app's own count of days, as one row that opens to the leads. */
  | { kind: 'check'; key: string; day: string; cards: readonly LeadFlowBoardCard[]; count: number }
  /** A task with a due date. */
  | { kind: 'task'; key: string; day: string; task: TaskWithCompany }
  /** All leads that wait for review, as one row that leads to Review. */
  | { kind: 'review'; key: 'review'; day: null; count: number }
  /** The leads before their first message that have no date, as one row that leads to the Lead flow. */
  | { kind: 'prepare'; key: 'prepare'; day: null; count: number }
  /** The drafts that wait for approval and that no card asks for, as one row that leads to Outreach. */
  | { kind: 'drafts'; key: 'drafts'; day: null; count: number }
  /** A meeting that no card already shows: coming, or waiting for its summary. */
  | { kind: 'meeting'; key: string; day: string; meeting: MeetingItem; toSummarize: boolean };

export interface TodayLists {
  overdue: TodayItem[];
  today: TodayItem[];
  check: TodayItem[];
  week: TodayItem[];
  /** The earliest dated item after the coming week, for the "you are clear" block. */
  later: TodayItem | null;
  /** Things that wait for someone here (everything but coming meetings). */
  waiting: number;
}

const awaitingReview = (card: LeadFlowBoardCard): boolean => AWAITING_REVIEW.some((status) => status === card.status);

/** The day a card is listed under. A coming meeting is listed on its own day, also when a task of the company is due before it. */
function dayOfCard(card: LeadFlowBoardCard): string | null {
  const { kind, at } = card.flow.next;
  return kind === 'meeting_upcoming' && typeof at === 'string' ? dayOf(at) : nextDayOf(card);
}

/** The steps before the first message, a request to connect included. Without a date they are a pile to work through, not something of the day. */
const PREPARING: readonly LeadFlowAction[] = ['pick_contact', 'find_route', 'draft_message', 'check_invite'];
const isUndatedPreparation = (card: LeadFlowBoardCard): boolean => PREPARING.includes(card.flow.next.kind) && dayOfCard(card) === null;

/** Steps that stay a row of their own when their only date is a task's: they have a moment of their own. */
const OWN_MOMENT: readonly LeadFlowAction[] = ['meeting_upcoming', 'summarize'];

/** The card's date is only that of a task listed here too: the task's row says it, so the card would say it twice. */
function isSaidByTask(card: LeadFlowBoardCard, taskIds: ReadonlySet<number>): boolean {
  return card.next_task !== null && card.next_task.due_date !== null && taskIds.has(card.next_task.id) && !OWN_MOMENT.includes(card.flow.next.kind);
}

/** Whether the step came due by the app's count of days since the last message: nobody set that date, so it is not late. */
function isDueByCount(card: LeadFlowBoardCard, today: string): boolean {
  const day = dayOfCard(card);
  return (card.next_task === null || card.next_task.due_date === null) && !OWN_MOMENT.includes(card.flow.next.kind) && day !== null && day <= today;
}

/** One row for each person and step; a lead that is alone in its row is shown as itself. */
function checkItems(cards: readonly LeadFlowBoardCard[]): TodayItem[] {
  const groups = new Map<string, LeadFlowBoardCard[]>();
  for (const card of cards) {
    const key = `${card.flow.next.kind}-${card.owner_id ?? 'none'}`;
    groups.set(key, [...(groups.get(key) ?? []), card]);
  }
  return [...groups].flatMap(([key, group]): TodayItem[] => {
    const sorted = group.toSorted((a, b) => (dayOfCard(a) ?? '').localeCompare(dayOfCard(b) ?? '') || a.company_name.localeCompare(b.company_name));
    const [first] = sorted;
    if (first === undefined) return [];
    if (sorted.length === 1) return [{ kind: 'card', key: `card-${first.id}`, day: dayOfCard(first), card: first }];
    return [{ kind: 'check', key: `check-${key}`, day: dayOfCard(first) ?? '', cards: sorted, count: sorted.length }];
  });
}

/** How many of the cards wait for a review decision. */
function reviewCount(cards: readonly LeadFlowBoardCard[]): number {
  return cards.filter(awaitingReview).length;
}

function sectionOf(item: TodayItem, today: string): TodaySection | 'later' {
  if (item.kind === 'check' || (item.kind === 'card' && isDueByCount(item.card, today))) return 'check';
  if (item.day === null) {
    // A meeting that ended without a summary is late by definition; any other undated step is for today.
    return item.kind === 'card' && item.card.flow.next.kind === 'summarize' ? 'overdue' : 'today';
  }
  // The same for a meeting that no card shows.
  if (item.kind === 'meeting' && item.toSummarize) return 'overdue';
  if (item.day < today) return 'overdue';
  if (item.day === today) return 'today';
  return item.day <= addDays(today, WEEK_DAYS) ? 'week' : 'later';
}

const ORDER = { meeting: 0, task: 1, card: 2, check: 3, review: 4, drafts: 5, prepare: 6 } as const;

/** Meetings by their hour, then tasks, then the steps of the leads, then the piles. */
function rank(item: TodayItem): number {
  return item.kind === 'card' && item.card.flow.next.kind === 'meeting_upcoming' ? ORDER.meeting : ORDER[item.kind];
}

/** When a coming meeting starts; empty for every other row. */
function startOf(item: TodayItem): string {
  if (item.kind === 'meeting') return new Date(item.meeting.scheduled_at).toISOString();
  return item.kind === 'card' && item.card.flow.next.kind === 'meeting_upcoming' && typeof item.card.flow.next.at === 'string' ? item.card.flow.next.at : '';
}

/** The meetings a card already shows as its next step. */
function meetingsOnCards(cards: readonly LeadFlowBoardCard[]): Set<unknown> {
  return new Set(cards.flatMap((card) => {
    const { kind, meeting_id: meetingId } = card.flow.next;
    return kind === 'meeting_upcoming' || kind === 'summarize' ? [meetingId] : [];
  }));
}

/** The scheduled meetings that no card shows, as rows: those of the coming week and those waiting for a summary. */
function meetingItems(cards: readonly LeadFlowBoardCard[], meetings: readonly MeetingItem[], now: Date): TodayItem[] {
  const shown = meetingsOnCards(cards);
  return meetings.filter((meeting) => meeting.status === 'scheduled' && !shown.has(meeting.id))
    .map((meeting): TodayItem => ({ kind: 'meeting', key: `meeting-${meeting.id}`, day: dayOf(meeting.scheduled_at), meeting, toSummarize: needsSummary(meeting, now) }));
}

/** How many of the waiting drafts are not already asked for by a card ("Approve the draft" is that card's next step). */
function otherDrafts(cards: readonly LeadFlowBoardCard[], drafts: readonly PendingDraft[]): number {
  const asked = new Set<number | null>(cards.filter((card) => card.flow.next.kind === 'send').map((card) => card.id));
  return drafts.filter((draft) => !asked.has(draft.lead_id)).length;
}

export interface TodaySources {
  cards: readonly LeadFlowBoardCard[];
  tasks: readonly TaskWithCompany[];
  meetings?: readonly MeetingItem[];
  drafts?: readonly PendingDraft[];
  /** YYYY-MM-DD */
  today: string;
  now?: Date;
}

/** Only what is one person's: the leads they own, their own tasks and the meetings they take part in. */
export function onlyMine<Sources extends Pick<TodaySources, 'cards' | 'tasks' | 'meetings'>>(sources: Sources, userId: string): Sources {
  return {
    ...sources,
    cards: sources.cards.filter((card) => card.owner_id === userId),
    tasks: sources.tasks.filter((task) => task.assignee_id === userId),
    meetings: sources.meetings?.filter((meeting) => isMyMeeting(meeting, userId)),
  };
}

/** The person a row waits for, or null for a pile and for what nobody owns. */
export function personOf(item: TodayItem): string | null {
  if (item.kind === 'card') return item.card.owner_name;
  if (item.kind === 'check') return item.cards[0]?.owner_name ?? null;
  if (item.kind === 'task') return item.task.assignee?.display_name ?? null;
  return item.kind === 'meeting' ? item.meeting.organizer?.display_name ?? null : null;
}

/**
 * Row sources (DESIGN.md 7.2): cards whose next step waits on their owner, meetings to come, meetings that wait for a
 * summary, tasks with a due date. Cards that wait for review are one row, and so are those before their first message
 * without a date; closed cards and cards that wait on the company are left out. A task that dates its card is listed
 * alone. A step that came due by the app's own count of days is under `check`, never overdue: only a date a person set, or
 * a meeting without its summary, is late. Meetings that no card shows come as meeting rows, and drafts that no card asks for are one row.
 */
export function todayLists({ cards, tasks, today, meetings = [], drafts = [], now = new Date() }: TodaySources): TodayLists {
  const review = reviewCount(cards);
  const waitingDrafts = otherDrafts(cards, drafts);
  const dated = tasks.filter((task) => task.due_date !== null && !task.done);
  const taskIds = new Set(dated.map((task) => task.id));
  const active = cards.filter((card) => !awaitingReview(card) && (needsYou(card) || card.flow.next.kind === 'meeting_upcoming'));
  const preparing = active.filter(isUndatedPreparation).length;
  const listed = active.filter((card) => !isUndatedPreparation(card) && !isSaidByTask(card, taskIds));
  const items: TodayItem[] = [
    ...checkItems(listed.filter((card) => isDueByCount(card, today))),
    ...listed.filter((card) => !isDueByCount(card, today))
      .map((card): TodayItem => ({ kind: 'card', key: `card-${card.id}`, day: dayOfCard(card), card })),
    ...meetingItems(cards, meetings, now),
    ...(review > 0 ? [{ kind: 'review', key: 'review', day: null, count: review } satisfies TodayItem] : []),
    ...(waitingDrafts > 0 ? [{ kind: 'drafts', key: 'drafts', day: null, count: waitingDrafts } satisfies TodayItem] : []),
    ...(preparing > 0 ? [{ kind: 'prepare', key: 'prepare', day: null, count: preparing } satisfies TodayItem] : []),
    ...dated.flatMap((task): TodayItem[] => (task.due_date === null ? [] : [{ kind: 'task', key: `task-${task.id}`, day: task.due_date, task }])),
  ].sort((a, b) => {
    const [dayA, dayB] = [a.day ?? today, b.day ?? today];
    if (dayA !== dayB) return dayA < dayB ? -1 : 1;
    return rank(a) - rank(b) || startOf(a).localeCompare(startOf(b)) || a.key.localeCompare(b.key, 'en', { numeric: true });
  });

  const lists: TodayLists = { overdue: [], today: [], check: [], week: [], later: null, waiting: 0 };
  for (const item of items) {
    const section = sectionOf(item, today);
    if (section === 'later') lists.later ??= item;
    else {
      lists[section].push(item);
      const coming = (item.kind === 'card' && item.card.flow.next.kind === 'meeting_upcoming') || (item.kind === 'meeting' && !item.toSummarize);
      if (!coming) lists.waiting += 'count' in item ? item.count : 1;
    }
  }
  return lists;
}
