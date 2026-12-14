// The words, icons and destinations of the lead flow, shared by the Lead flow screen and Today.

import { useMemo } from 'react';
import {
  CalendarClock, CalendarPlus, CircleCheck, FileSearch, Handshake, Hourglass, MessageCircleReply, NotebookPen, PenLine, Reply, Route, Send, UserCog,
  UserPlus, type LucideIcon,
} from 'lucide-react';
import { CLOSE_REASONS, LEAD_FLOW_STEPS } from '@ymt/domain';
import type { Language, LeadFlowAction, LeadFlowStep } from '@ymt/domain';
import { useI18n, type Translate } from '@/shared/i18n/index.ts';
import { needsYou } from '../api.ts';
import type { LeadFlowBoardCard } from '../types.ts';

const DAY_MS = 86_400_000;

// Typed over the domain list: an action without an icon does not compile.
export const ACTION_ICONS: Record<LeadFlowAction, LucideIcon> = {
  decide: FileSearch, assign: UserCog, pick_contact: UserPlus, find_route: Route, draft_message: PenLine, send: Send, wait: Hourglass,
  followup: Reply, answer: MessageCircleReply, schedule: CalendarPlus, meeting_upcoming: CalendarClock, summarize: NotebookPen, close: Handshake,
  done: CircleCheck,
};

/** The groups of the table: the open steps in order, then the closed cards split by how they ended. */
export const FLOW_GROUPS = [...LEAD_FLOW_STEPS.filter((step) => step !== 'closed'), 'won', 'lost'] as const;
export type FlowGroup = (typeof FLOW_GROUPS)[number];

export function isFlowStep(value: string | null): value is LeadFlowStep {
  return LEAD_FLOW_STEPS.some((step) => step === value);
}

/** Whether a closed lead ended as a client. */
export function isWon(card: Pick<LeadFlowBoardCard, 'flow' | 'status'>): boolean {
  return card.flow.step === 'closed' && (card.flow.next.outcome === 'won' || card.status === 'won');
}

export function flowGroupOf(card: Pick<LeadFlowBoardCard, 'flow' | 'status'>): FlowGroup {
  if (card.flow.step !== 'closed') return card.flow.step;
  return isWon(card) ? 'won' : 'lost';
}

/** The calendar day (YYYY-MM-DD, UTC) of a date or a date-time, the form task due dates are stored in. */
export function dayOf(value: string): string {
  return value.length === 10 ? value : new Date(value).toISOString().slice(0, 10);
}

/** The day `days` after `day` (both YYYY-MM-DD). */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The day of the card's next step, or null when it has no date. */
export function nextDayOf(card: Pick<LeadFlowBoardCard, 'next_date'>): string | null {
  return card.next_date === null ? null : dayOf(card.next_date);
}

/** An open card whose next step's date has passed. */
export function isOverdueCard(card: Pick<LeadFlowBoardCard, 'next_date' | 'flow'>, today: string): boolean {
  const day = nextDayOf(card);
  return card.flow.step !== 'closed' && day !== null && day < today;
}

/** Whole days the card has been at its step. */
export function daysAtStep(card: Pick<LeadFlowBoardCard, 'flow'>, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - Date.parse(card.flow.since)) / DAY_MS));
}

/** Where the lead's next action is done. */
export function actionTarget(card: Pick<LeadFlowBoardCard, 'id' | 'flow'>): string {
  const { kind } = card.flow.next;
  if (kind === 'decide' || kind === 'assign') return '/review';
  if (kind === 'send') return '/outreach?view=approve';
  // The meeting panel opens with its summary form; scheduling opens the dialog on the lead's page.
  if (kind === 'summarize' && typeof card.flow.next.meeting_id === 'number') return `/meetings?meeting=${card.flow.next.meeting_id}`;
  if (kind === 'schedule') return `/leads/${card.id}?schedule=1`;
  return `/leads/${card.id}`;
}

/** Short numeric in Hebrew ("5.12"), short month in English ("5 Dec"); with the year when it is not this year. */
export function shortDay(day: string, language: Language, thisYear: string = new Date().toISOString().slice(0, 4)): string {
  const [year = '', month = '', date = ''] = day.split('-');
  const sameYear = year === thisYear;
  if (language === 'he') return `${Number(date)}.${Number(month)}${sameYear ? '' : `.${year.slice(2)}`}`;
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric', timeZone: 'UTC' });
}

function actionLabel(t: Translate, day: (value: string) => string, card: Pick<LeadFlowBoardCard, 'flow' | 'status'>): string {
  const { next, step } = card.flow;
  if (next.kind === 'send') return t(step === 'replied' ? 'flowAction.sendReply' : 'flowAction.send');
  if (next.kind === 'meeting_upcoming') return typeof next.at === 'string' ? t('flowAction.meeting_upcoming', { date: day(next.at) }) : t('flowStep.meeting');
  if (next.kind === 'done') {
    if (isWon(card)) return t('flowAction.won');
    const reason = CLOSE_REASONS.find((item) => item === next.reason);
    return t('flowAction.lost', { reason: t(reason ? `closeReason.${reason}` : 'closeReason.unknown') });
  }
  return t(`flowAction.${next.kind}`);
}

export interface FlowText {
  stepLabel: (step: LeadFlowStep) => string;
  groupLabel: (group: FlowGroup) => string;
  /** The card's next action in words. */
  actionLabel: (card: Pick<LeadFlowBoardCard, 'flow' | 'status'>) => string;
  /** The words of the button that does the next action; null when the action is not the owner's. */
  doLabel: (card: Pick<LeadFlowBoardCard, 'flow'>) => string | null;
  /** A date or date-time as a short day. */
  day: (value: string) => string;
  /** What happened last on the card, in words ("Message sent 28 Nov"); null when nothing did. */
  lastActivity: (card: Pick<LeadFlowBoardCard, 'last_action'>) => string | null;
}

const LAST_KEYS = { sent: 'flow.last.sent', reply: 'flow.last.reply', meeting: 'flow.last.meeting' } as const;

export function useFlowText(): FlowText {
  const { t, language } = useI18n();
  return useMemo(() => {
    const day = (value: string) => shortDay(dayOf(value), language);
    return {
      stepLabel: (step) => t(`flowStep.${step}`),
      groupLabel: (group) => t(`flowStep.${group}`),
      actionLabel: (card) => actionLabel(t, day, card),
      doLabel: (card) => {
        const { kind } = card.flow.next;
        if (!needsYou(card) || kind === 'wait' || kind === 'meeting_upcoming' || kind === 'done') return null;
        return t(`flowAction.do.${kind}`);
      },
      day,
      lastActivity: (card) => (card.last_action === null ? null : t(LAST_KEYS[card.last_action.type], { date: day(card.last_action.at) })),
    };
  }, [t, language]);
}
