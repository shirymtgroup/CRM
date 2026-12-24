// The lead flow: where a lead stands, from the find to the close, and the one next action that moves it on.
// Pure: derived from the lead, its drafts, meetings and people, so it never goes out of step with the data.
import type { CloseReason, ClosedStatus, DraftKind, DraftStatus, LeadFlowAction, LeadFlowStep, LeadStage, LeadStatus } from './enums.ts';
import { IN_REVIEW } from './enums.ts';

const DAY_MS = 86_400_000;
const OPEN_DRAFT: readonly DraftStatus[] = ['pending', 'approved'];

export interface FlowLead {
  id: number;
  status: LeadStatus;
  /** Set once the lead is accepted (status open, won or lost). */
  stage: LeadStage | null;
  created_at: string;
  decided_at: string | null;
  /** Set by a person when the company answered (reading replies automatically is on the coming-soon list). */
  replied_at?: string | null;
  stage_changed_at: string | null;
  closed_at: string | null;
  close_reason: CloseReason | null;
  close_note: string | null;
  /** How far the first approach got, as the companies board shows it (`leads.approach_step`). */
  approach_step?: string | null;
}
export interface FlowDraft { id: number; kind: DraftKind; status: DraftStatus; contact_id: number | null; created_at: string; sent_at: string | null }
export interface FlowMeeting { id: number; status: 'scheduled' | 'done' | 'cancelled'; scheduled_at: string; created_at: string; lead_id: number | null }
export interface FlowPerson { opted_out_at?: string | null; email: string | null; linkedin_url: string | null; phone?: string | null }

export interface LeadFlowInput {
  lead: FlowLead;
  /** Drafts written for this lead. */
  drafts: readonly FlowDraft[];
  /** When the company was last written to, in the CRM or outside it (its latest outbound timeline entry). */
  last_outbound_at?: string | null;
  /** Meetings of the lead's company (any lead). */
  meetings: readonly FlowMeeting[];
  /** Confirmed contacts of the company. */
  contacts: readonly FlowPerson[];
  /** Suggested contacts of the company that are still waiting for a decision. */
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
  /** For a closed lead: the step the work really got to before closing. */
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

/** Board steps that say a message went out, wherever it was sent from (rule R-FLOW-27). */
const MESSAGE_STEPS: readonly string[] = ['linkedin_sent', 'email_sent', 'reminder_sent'];

/** Steps that start over with the first message: nothing was sent yet, or a connection was just accepted (rule R-FLOW-28). */
const FIRST_MESSAGE_STEPS: readonly string[] = ['not_started', 'invite_accepted'];

/** The drafts that count as sent: none when the approach stands before its first message, whatever was sent earlier. */
function sentDrafts(input: LeadFlowInput): FlowDraft[] {
  if (FIRST_MESSAGE_STEPS.includes(input.lead.approach_step ?? '')) return [];
  return input.drafts.filter((draft) => draft.status === 'sent' && draft.sent_at !== null);
}

/**
 * Waiting for an answer to a message the companies board says was sent. The day is the latest one known; without any
 * there is no follow-up date. A reminder counts as one follow-up.
 */
function boardWaiting(input: LeadFlowInput, now: Date, last: FlowDraft | null, sendNext: NextAction | null, fallback: string): LeadFlow {
  const days = [last?.sent_at, input.last_outbound_at].filter((day): day is string => typeof day === 'string').sort();
  const at = days.at(-1) ?? null;
  const contactId = last?.contact_id ?? null;
  if (sendNext) return { step: 'waiting', since: at ?? fallback, next: sendNext };
  if (at === null) return { step: 'waiting', since: fallback, next: { kind: 'wait', contact_id: contactId, due_at: null } };
  const written = sentDrafts(input).filter((draft) => draft.kind === 'approach_followup' && draft.contact_id === contactId).length;
  const done = Math.max(written, input.lead.approach_step === 'reminder_sent' ? 1 : 0);
  const dueAt = new Date(Date.parse(at) + input.settings.followup_after_days * DAY_MS).toISOString();
  const limit = done >= input.settings.max_followups;
  return {
    step: 'waiting',
    since: at,
    next: !limit && dueAt <= now.toISOString()
      ? { kind: 'followup', contact_id: contactId, number: done + 1, due_at: dueAt }
      : { kind: 'wait', contact_id: contactId, due_at: limit ? null : dueAt },
  };
}

/**
 * A connection request went out on LinkedIn and no message with it (rule R-FLOW-28). There is nothing to follow up: after
 * the usual days a person looks whether it was accepted, and at once when nobody knows the day it was sent.
 */
function inviteWaiting(input: LeadFlowInput, now: Date, sendNext: NextAction | null, fallback: string): LeadFlow {
  const at = input.last_outbound_at ?? null;
  const since = at ?? fallback;
  if (sendNext) return { step: 'waiting', since, next: sendNext };
  const dueAt = at === null ? null : new Date(Date.parse(at) + input.settings.followup_after_days * DAY_MS).toISOString();
  const waits = dueAt !== null && dueAt > now.toISOString();
  return { step: 'waiting', since, next: { kind: waits ? 'wait' : 'check_invite', due_at: dueAt } };
}

function skippedSteps(input: LeadFlowInput): LeadFlowStep[] {
  const sent = sentDrafts(input).length > 0 || MESSAGE_STEPS.includes(input.lead.approach_step ?? '');
  const met = input.meetings.some((meeting) => meeting.status !== 'cancelled');
  return [
    ...(sent ? [] : ['message', 'waiting'] as LeadFlowStep[]),
    ...(input.lead.replied_at ? [] : ['replied'] as LeadFlowStep[]),
    ...(met ? [] : ['meeting'] as LeadFlowStep[]),
  ];
}

/**
 * Where an accepted lead stands while it is open (also used to tell how far a closed one got). The stage is set by
 * hand: quote is quote; a meeting of the lead (or logged after it was accepted) or the stage meeting is meeting,
 * unless a person set the lead back to approach after that meeting was held;
 * inside approach the step comes from the recorded reply, the approach step of the companies board and the drafts.
 */
function openFlow(input: LeadFlowInput, now: Date): LeadFlow {
  const { lead } = input;
  const since = lead.stage_changed_at ?? lead.decided_at ?? lead.created_at;
  if (lead.stage === 'quote') return { step: 'quote', since, next: { kind: 'close', lead_id: lead.id } };

  const setBack = (meeting: FlowMeeting) => lead.stage === 'approach' && meeting.status === 'done'
    && lead.stage_changed_at !== null && Date.parse(meeting.scheduled_at) < Date.parse(lead.stage_changed_at);
  const meetings = input.meetings.filter((meeting) => meeting.status !== 'cancelled' && !setBack(meeting)
    && (meeting.lead_id === lead.id || (lead.decided_at !== null && meeting.created_at >= lead.decided_at)));
  const meeting = latest(meetings, 'scheduled_at');
  if (meeting) {
    if (meeting.status === 'done') return { step: 'meeting', since: meeting.scheduled_at, next: { kind: 'close', lead_id: lead.id } };
    const upcoming = meeting.scheduled_at > now.toISOString();
    return {
      step: 'meeting',
      since: meeting.created_at,
      next: upcoming ? { kind: 'meeting_upcoming', meeting_id: meeting.id, at: meeting.scheduled_at } : { kind: 'summarize', meeting_id: meeting.id },
    };
  }
  if (lead.stage === 'meeting') return { step: 'meeting', since, next: { kind: 'schedule', contact_id: null, lead_id: lead.id } };

  const open = latest(input.drafts.filter((draft) => OPEN_DRAFT.includes(draft.status)), 'created_at');
  const sendNext: NextAction | null = open
    ? { kind: 'send', draft_id: open.id, draft_kind: open.kind, approved: open.status === 'approved' } : null;
  const last = latest(sentDrafts(input), 'sent_at');

  if (lead.replied_at) {
    // A draft already written goes out first; otherwise the next thing is to book a meeting.
    return { step: 'replied', since: lead.replied_at, next: sendNext ?? { kind: 'schedule', contact_id: last?.contact_id ?? null, lead_id: lead.id } };
  }

  if (lead.approach_step === 'invite_sent') return inviteWaiting(input, now, sendNext, since);
  if (MESSAGE_STEPS.includes(lead.approach_step ?? '')) return boardWaiting(input, now, last, sendNext, since);

  if (last && last.sent_at) {
    if (sendNext) return { step: 'waiting', since: last.sent_at, next: sendNext };
    const toPerson = input.drafts.filter((draft) => draft.contact_id === last.contact_id);
    const followup = followupState(toPerson, input.settings, now);
    if (followup === null) throw new Error('A sent draft must have a follow-up state.');
    return {
      step: 'waiting',
      since: last.sent_at,
      next: followup.due
        ? { kind: 'followup', contact_id: last.contact_id, number: followup.number, due_at: followup.due_at }
        : { kind: 'wait', contact_id: last.contact_id, due_at: followup.blocker === 'limit' ? null : followup.due_at },
    };
  }

  if (open && sendNext) return { step: 'message', since: open.created_at, next: sendNext };
  return { step: 'approved', since: lead.decided_at ?? lead.created_at, next: { kind: reachAction(input) } };
}

const inReview = (status: LeadStatus) => IN_REVIEW.some((value) => value === status);
const isClosed = (status: LeadStatus): status is ClosedStatus => status === 'won' || status === 'lost';

/** Returns null for leads that left the flow (rejected or deferred). */
export function leadFlowFor(input: LeadFlowInput): LeadFlow | null {
  const { lead } = input;
  const now = input.now ?? new Date();
  if (lead.status === 'rejected' || lead.status === 'deferred') return null;
  if (inReview(lead.status)) {
    return { step: 'review', since: lead.created_at, next: { kind: lead.status === 'manual_assignment' ? 'assign' : 'decide' } };
  }
  const current: LeadFlow = { ...openFlow(input, now), skipped: skippedSteps(input) };
  if (isClosed(lead.status)) {
    return {
      step: 'closed', reached: current.step, skipped: current.skipped, since: lead.closed_at ?? lead.created_at,
      next: { kind: 'done', outcome: lead.status, reason: lead.close_reason, note: lead.close_note, lead_id: lead.id },
    };
  }
  return current;
}
