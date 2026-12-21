// What Today lists, built from the person's lead-flow board and their open tasks: which rows there are and under
// which heading each one goes. Pure, so the rules are tested without a screen.

import { AWAITING_REVIEW } from '@ymt/domain';
import { needsYou } from '@/features/flow/index.ts';
import type { LeadFlowBoardCard } from '@/features/flow/index.ts';
import { nextDayOf } from '@/features/flow/components/flowText.ts';
import { needsSummary, type MeetingItem } from '@/features/meetings/index.ts';
import type { TaskWithCompany } from '@/features/tasks/index.ts';
import { addDays, dayOf } from '@/shared/lib/days.ts';
import type { PendingDraft } from '../api.ts';

export const TODAY_SECTIONS = ['overdue', 'today', 'week'] as const;
export type TodaySection = (typeof TODAY_SECTIONS)[number];
export const WEEK_DAYS = 7;

export type TodayItem =
  /** A lead whose next step is mine, or that has a meeting coming. `day` is null when the step has no date. */
  | { kind: 'card'; key: string; day: string | null; card: LeadFlowBoardCard }
  /** One of my tasks with a due date. */
  | { kind: 'task'; key: string; day: string; task: TaskWithCompany }
  /** All my leads that wait for review, as one row that leads to Review. */
  | { kind: 'review'; key: 'review'; day: null; count: number }
  /** My drafts that wait for approval and that no card of mine asks for, as one row that leads to Outreach. */
  | { kind: 'drafts'; key: 'drafts'; day: null; count: number }
  /** A meeting I organise or take part in that no card of mine already shows: coming, or waiting for its summary. */
  | { kind: 'meeting'; key: string; day: string; meeting: MeetingItem; toSummarize: boolean };

export interface TodayLists {
  overdue: TodayItem[];
  today: TodayItem[];
  week: TodayItem[];
  /** The earliest dated item after the coming week, for the "you are clear" block. */
  later: TodayItem | null;
  /** Rows that wait for me (everything but coming meetings). */
  needsMe: number;
}

const awaitingReview = (card: LeadFlowBoardCard): boolean => AWAITING_REVIEW.some((status) => status === card.status);

/** The day a card is listed under. A coming meeting is listed on its own day, also when a task of the company is due before it. */
function dayOfCard(card: LeadFlowBoardCard): string | null {
  const { kind, at } = card.flow.next;
  return kind === 'meeting_upcoming' && typeof at === 'string' ? dayOf(at) : nextDayOf(card);
}

/** How many of the cards wait for the person's review decision. */
function reviewCount(cards: readonly LeadFlowBoardCard[]): number {
  return cards.filter(awaitingReview).length;
}

function sectionOf(item: TodayItem, today: string): TodaySection | 'later' {
  if (item.day === null) {
    // A meeting that ended without a summary is late by definition; any other undated step of mine is for today.
    return item.kind === 'card' && item.card.flow.next.kind === 'summarize' ? 'overdue' : 'today';
  }
  // A meeting that ended without a summary is late, whatever its day.
  if (item.kind === 'meeting' && item.toSummarize) return 'overdue';
  if (item.day < today) return 'overdue';
  if (item.day === today) return 'today';
  return item.day <= addDays(today, WEEK_DAYS) ? 'week' : 'later';
}

const ORDER = { card: 0, meeting: 1, review: 2, drafts: 3, task: 4 } as const;

/** The meetings a card of mine already shows as its next step. */
function meetingsOnCards(cards: readonly LeadFlowBoardCard[]): Set<unknown> {
  return new Set(cards.flatMap((card) => {
    const { kind, meeting_id: meetingId } = card.flow.next;
    return kind === 'meeting_upcoming' || kind === 'summarize' ? [meetingId] : [];
  }));
}

/** My scheduled meetings that no card shows, as rows: those of the coming week and those waiting for a summary. */
function meetingItems(cards: readonly LeadFlowBoardCard[], meetings: readonly MeetingItem[], now: Date): TodayItem[] {
  const shown = meetingsOnCards(cards);
  return meetings.filter((meeting) => meeting.status === 'scheduled' && !shown.has(meeting.id))
    .map((meeting): TodayItem => ({ kind: 'meeting', key: `meeting-${meeting.id}`, day: dayOf(meeting.scheduled_at), meeting, toSummarize: needsSummary(meeting, now) }));
}

/** How many of my waiting drafts are not already asked for by a card ("Approve the draft" is that card's next step). */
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

/**
 * Row sources (DESIGN.md 7.2): my cards whose next step needs me, meetings to come, meetings that wait for a summary,
 * my tasks with a due date. Cards that wait for review are one row; closed cards and cards that wait on someone else
 * are left out. My meetings that no card of mine shows (another person's lead, or no lead) come as meeting rows, and my
 * drafts that no card asks for are one row.
 */
export function todayLists({ cards, tasks, today, meetings = [], drafts = [], now = new Date() }: TodaySources): TodayLists {
  const review = reviewCount(cards);
  const waitingDrafts = otherDrafts(cards, drafts);
  const items: TodayItem[] = [
    ...cards.filter((card) => !awaitingReview(card) && (needsYou(card) || card.flow.next.kind === 'meeting_upcoming'))
      .map((card): TodayItem => ({ kind: 'card', key: `card-${card.id}`, day: dayOfCard(card), card })),
    ...meetingItems(cards, meetings, now),
    ...(review > 0 ? [{ kind: 'review', key: 'review', day: null, count: review } satisfies TodayItem] : []),
    ...(waitingDrafts > 0 ? [{ kind: 'drafts', key: 'drafts', day: null, count: waitingDrafts } satisfies TodayItem] : []),
    ...tasks.flatMap((task): TodayItem[] => (task.due_date === null || task.done ? [] : [{ kind: 'task', key: `task-${task.id}`, day: task.due_date, task }])),
  ].sort((a, b) => {
    const [dayA, dayB] = [a.day ?? today, b.day ?? today];
    if (dayA !== dayB) return dayA < dayB ? -1 : 1;
    return ORDER[a.kind] - ORDER[b.kind] || a.key.localeCompare(b.key, 'en', { numeric: true });
  });

  const lists: TodayLists = { overdue: [], today: [], week: [], later: null, needsMe: 0 };
  for (const item of items) {
    const section = sectionOf(item, today);
    if (section === 'later') lists.later ??= item;
    else {
      lists[section].push(item);
      const coming = (item.kind === 'card' && item.card.flow.next.kind === 'meeting_upcoming') || (item.kind === 'meeting' && !item.toSummarize);
      if (!coming) lists.needsMe += item.kind === 'review' || item.kind === 'drafts' ? item.count : 1;
    }
  }
  return lists;
}
