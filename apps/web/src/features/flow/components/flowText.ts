// The words, icons and destinations of the lead flow, shared by the Lead flow screen and Today.

import { useMemo } from 'react';
import {
  CalendarClock, CalendarPlus, CircleCheck, FileSearch, Handshake, Hourglass, MessageCircleReply, NotebookPen, PenLine, Reply, Route, Send, UserCheck, UserCog,
  UserPlus, type LucideIcon,
} from 'lucide-react';
import { CLOSE_REASONS, LEAD_FLOW_STEPS } from '@ymt/domain';
import type { LeadFlow, LeadFlowAction, LeadFlowStep } from '@ymt/domain';
import { shortDay, useI18n, type Translate } from '@/shared/i18n/index.ts';
import { dayOf, daysSince } from '@/shared/lib/days.ts';
import { needsYou } from '../api.ts';
import type { LeadFlowBoardCard } from '../types.ts';

// Typed over the domain list: an action without an icon does not compile.
export const ACTION_ICONS: Record<LeadFlowAction, LucideIcon> = {
  decide: FileSearch, assign: UserCog, pick_contact: UserPlus, find_route: Route, draft_message: PenLine, send: Send, wait: Hourglass,
  check_invite: UserCheck, followup: Reply, answer: MessageCircleReply, schedule: CalendarPlus, meeting_upcoming: CalendarClock, summarize: NotebookPen, close: Handshake,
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
  return daysSince(card.flow.since, now.getTime());
}

/** The draft that waits, in the queue it waits in: to approve, or approved and to send. */
function draftTarget(next: LeadFlow['next']): string {
  const draft = typeof next.draft_id === 'number' ? `&draft=${next.draft_id}` : '';
  return `/outreach?view=${next.approved === true ? 'send' : 'approve'}${draft}`;
}

/** Where the lead's next action is done. */
export function actionTarget(card: Pick<LeadFlowBoardCard, 'id' | 'company_id' | 'flow'>): string {
  const { kind } = card.flow.next;
  if (kind === 'decide' || kind === 'assign') return '/review';
  if (kind === 'send') return draftTarget(card.flow.next);
  if (kind === 'followup' && typeof card.flow.next.contact_id === 'number') return `/outreach?view=followups&person=${card.flow.next.contact_id}`;
  if (kind === 'pick_contact' || kind === 'find_route') return `/companies/${card.company_id}`;
  // The meeting panel opens with its summary form; scheduling opens the dialog on the lead's page.
  if (kind === 'summarize' && typeof card.flow.next.meeting_id === 'number') return `/meetings?meeting=${card.flow.next.meeting_id}`;
  if (kind === 'schedule') return `/leads/${card.id}?schedule=1`;
  return `/leads/${card.id}`;
}

/** The board's short day ("5.12" / "5 Dec"), shared with other screens. */
export { shortDay };

/** The words of a meeting ahead: a phone call is called one. */
export function upcomingLabel(t: Translate, card: Pick<LeadFlowBoardCard, 'meeting_kind'>, date: string): string {
  return t(card.meeting_kind === 'phone' ? 'flowAction.call_upcoming' : 'flowAction.meeting_upcoming', { date });
}

type LabelledCard = Pick<LeadFlowBoardCard, 'flow' | 'status' | 'meeting_kind'>;

function actionLabel(t: Translate, day: (value: string) => string, card: LabelledCard): string {
  const { next, step } = card.flow;
  if (next.kind === 'send') return t(step === 'replied' ? 'flowAction.sendReply' : 'flowAction.send');
  if (next.kind === 'meeting_upcoming') return typeof next.at === 'string' ? upcomingLabel(t, card, day(next.at)) : t('flowStep.meeting');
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
  actionLabel: (card: LabelledCard) => string;
  /** The words of the button that does the next action; null when the action is not the owner's. */
  doLabel: (card: Pick<LeadFlowBoardCard, 'flow'>) => string | null;
  /** A date or date-time as a short day. */
  day: (value: string) => string;
  /** What happened last on the card, in words ("Message sent 28 Nov"); null when nothing did. */
  lastActivity: (card: Pick<LeadFlowBoardCard, 'last_action'>) => string | null;
}

const LAST_KEYS = { sent: 'flow.last.sent', invite: 'flow.last.invite', reply: 'flow.last.reply', meeting: 'flow.last.meeting' } as const;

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
