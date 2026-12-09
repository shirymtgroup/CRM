// The lead flow: where a lead card stands, from the find to the closed deal, and the one next action that moves it on.
// Pure: derived from the card, its deal, drafts, meetings and people, so it never goes out of step with the data.
import type { CloseReason, DealStatus, DraftKind, DraftStatus, LeadFlowAction, LeadFlowStep, ReviewStatus } from './enums.ts';

const DAY_MS = 86_400_000;
const IN_REVIEW: readonly ReviewStatus[] = ['draft', 'needs_review', 'manual_assignment', 'verify'];
const OPEN_DRAFT: readonly DraftStatus[] = ['pending', 'approved'];
/** Deal stages that mean the talks moved on even when no meeting is logged (e.g. a lead moved by hand). */
const TALKING_STAGES = ['call', 'meeting'];
const QUOTE_STAGES = ['proposal', 'contract'];

export interface FlowCard {
  status: ReviewStatus; created_at: string; decided_at: string | null;
  /** Set by a person when the company answered (reading replies automatically is on the coming-soon list). */
  replied_at?: string | null;
}
export interface FlowDeal {
  id: number; stage: string; status: DealStatus; stage_changed_at: string; created_at: string;
  closed_at: string | null; close_reason: CloseReason | null; close_note: string | null;
}
export interface FlowDraft { id: number; kind: DraftKind; status: DraftStatus; contact_id: number | null; created_at: string; sent_at: string | null }
export interface FlowMeeting { id: number; status: 'scheduled' | 'done' | 'cancelled'; scheduled_at: string; created_at: string; deal_id: number | null }
export interface FlowPerson { opted_out_at?: string | null; email: string | null; linkedin_url: string | null; phone?: string | null }

export interface LeadFlowInput {
  card: FlowCard;
  /** The deal opened from this card, if any. */
  deal: FlowDeal | null;
  /** Drafts written for this card. */
  drafts: readonly FlowDraft[];
  /** Meetings of the card's company (any deal). */
  meetings: readonly FlowMeeting[];
  /** Saved contacts of the company. */
  contacts: readonly FlowPerson[];
  /** Suggested contacts of this card that are still waiting for a decision. */
  openSuggestions: readonly FlowPerson[];
  company: { general_email: string | null; general_phone: string | null };
  settings: { max_followups: number; followup_after_days: number };
  now?: Date;
}

export interface NextAction { kind: LeadFlowAction; [detail: string]: unknown }
export interface LeadFlow {
  step: LeadFlowStep;
  since: string;
  next: NextAction;
  /** Steps that did not really happen, so a progress bar does not mark them done. */
  skipped?: LeadFlowStep[];
  /** For a closed card: the step the work really got to before closing. */
  reached?: LeadFlowStep;
}

function latest<Row extends object, Key extends keyof Row>(rows: readonly Row[], field: Key): Row | null {
  let best: Row | null = null;
  for (const row of rows) {
    if (best === null || row[field] > best[field]) best = row;
  }
  return best;
}

const hasRoute = (person: FlowPerson) => Boolean(person.email || person.linkedin_url || person.phone);

export interface FollowupState {
  due: boolean;
  /** Why no follow-up may be written now: the company replied, one is already waiting, or the limit is reached. */
  blocker: 'replied' | 'in_queue' | 'limit' | null;
  due_at: string;
  /** The number this follow-up would have (1 = first follow-up). */
  number: number;
  max: number;
  last_sent_at: string;
}

/**
 * Whether a follow-up to one person is due: the company did not reply, nothing is waiting in the queue, the limit is not reached, and
 * `followup_after_days` passed since the last message sent. `drafts` are all drafts addressed to that person.
 * Returns null when nothing was sent to the person yet.
 */
export function followupState(
  drafts: readonly Pick<FlowDraft, 'kind' | 'status' | 'sent_at'>[],
  settings: { max_followups: number; followup_after_days: number },
  now: Date = new Date(),
  replied = false,
): FollowupState | null {
  const sent = drafts.filter((draft) => draft.status === 'sent' && draft.sent_at !== null);
  const last = latest(sent, 'sent_at');
  if (last === null || last.sent_at === null) return null;
  const open = drafts.some((draft) => OPEN_DRAFT.includes(draft.status));
  const done = sent.filter((draft) => draft.kind === 'approach_followup').length;
  const dueAt = new Date(Date.parse(last.sent_at) + settings.followup_after_days * DAY_MS).toISOString();
  const blocker = replied ? 'replied' : open ? 'in_queue' : done >= settings.max_followups ? 'limit' : null;
  return {
    due: blocker === null && dueAt <= now.toISOString(), blocker, due_at: dueAt, number: done + 1,
    max: settings.max_followups, last_sent_at: last.sent_at,
  };
}

/**
 * Before the first message: write it when a saved contact can be reached; choose a contact when a search suggested a
 * person with a route or the company has a general e-mail or phone; otherwise nobody can be reached yet.
 */
function reachAction(input: LeadFlowInput): LeadFlowAction {
  if (input.contacts.some((contact) => !contact.opted_out_at && hasRoute(contact))) return 'draft_message';
  const suggested = input.openSuggestions.some((person) => person.email || person.linkedin_url);
  return suggested || input.company.general_email || input.company.general_phone ? 'pick_contact' : 'find_route';
}

function skippedSteps(input: LeadFlowInput): LeadFlowStep[] {
  const sent = input.drafts.some((draft) => draft.status === 'sent');
  const met = input.meetings.some((meeting) => meeting.status !== 'cancelled');
  return [
    ...(sent ? [] : ['message', 'waiting'] as LeadFlowStep[]),
    ...(input.card.replied_at ? [] : ['replied'] as LeadFlowStep[]),
    ...(met ? [] : ['meeting'] as LeadFlowStep[]),
  ];
}

/** Where a card stands while its deal is open (also used to tell how far a closed one got). */
function openFlow(input: LeadFlowInput, now: Date): LeadFlow {
  const { card, deal } = input;
  const dealId = deal ? deal.id : null;

  const meetings = input.meetings.filter((meeting) => meeting.status !== 'cancelled'
    && ((dealId !== null && meeting.deal_id === dealId) || (card.decided_at !== null && meeting.created_at >= card.decided_at)));
  const meeting = latest(meetings, 'scheduled_at');
  if (meeting) {
    if (meeting.status === 'done') return { step: 'meeting', since: meeting.scheduled_at, next: { kind: 'close', deal_id: dealId } };
    const upcoming = meeting.scheduled_at > now.toISOString();
    return {
      step: 'meeting',
      since: meeting.created_at,
      next: upcoming ? { kind: 'meeting_upcoming', meeting_id: meeting.id, at: meeting.scheduled_at } : { kind: 'summarize', meeting_id: meeting.id },
    };
  }

  if (deal && QUOTE_STAGES.includes(deal.stage)) return { step: 'quote', since: deal.stage_changed_at, next: { kind: 'close', deal_id: dealId } };
  if (deal && TALKING_STAGES.includes(deal.stage)) return { step: 'meeting', since: deal.stage_changed_at, next: { kind: 'schedule', contact_id: null, deal_id: dealId } };

  const open = latest(input.drafts.filter((draft) => OPEN_DRAFT.includes(draft.status)), 'created_at');
  const sendNext: NextAction | null = open
    ? { kind: 'send', draft_id: open.id, draft_kind: open.kind, approved: open.status === 'approved' } : null;
  const sent = input.drafts.filter((draft) => draft.status === 'sent' && draft.sent_at !== null);
  const last = latest(sent, 'sent_at');

  if (card.replied_at) {
    // A draft already written goes out first; otherwise the next thing is to book a meeting.
    return { step: 'replied', since: card.replied_at, next: sendNext ?? { kind: 'schedule', contact_id: last?.contact_id ?? null, deal_id: dealId } };
  }

  if (last && last.sent_at) {
    if (sendNext) return { step: 'waiting', since: last.sent_at, next: sendNext };
    const toPerson = input.drafts.filter((draft) => draft.contact_id === last.contact_id);
    const followup = followupState(toPerson, input.settings, now);
    if (followup === null) throw new Error('A sent draft must have a follow-up state.');
    return {
      step: 'waiting',
      since: last.sent_at,
      next: followup.due
        ? { kind: 'followup', contact_id: last.contact_id, number: followup.number }
        : { kind: 'wait', contact_id: last.contact_id, due_at: followup.blocker === 'limit' ? null : followup.due_at },
    };
  }

  if (open && sendNext) return { step: 'message', since: open.created_at, next: sendNext };
  return { step: 'approved', since: card.decided_at ?? card.created_at, next: { kind: reachAction(input) } };
}

/** Returns null for cards that left the flow (rejected or deferred). */
export function leadFlowFor(input: LeadFlowInput): LeadFlow | null {
  const { card, deal } = input;
  const now = input.now ?? new Date();
  if (card.status === 'rejected' || card.status === 'deferred') return null;
  if (IN_REVIEW.includes(card.status)) {
    return { step: 'review', since: card.created_at, next: { kind: card.status === 'manual_assignment' ? 'assign' : 'decide' } };
  }
  const current: LeadFlow = { ...openFlow(input, now), skipped: skippedSteps(input) };
  if (deal && deal.status !== 'open') {
    return {
      step: 'closed', reached: current.step, skipped: current.skipped, since: deal.closed_at ?? deal.created_at,
      next: { kind: 'done', outcome: deal.status, reason: deal.close_reason, note: deal.close_note, deal_id: deal.id },
    };
  }
  return current;
}
