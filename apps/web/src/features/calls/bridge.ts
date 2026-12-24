// What the CRM and the call tool say to each other. The tool runs in a closed frame (public/call-tool-frame.html): it
// has no access to the session, the database or the network, and messages are its only way in and out.

import type { MeetingKind } from '@ymt/domain';
import type { Json } from '@/shared/supabase/index.ts';
import type { CallMeeting, CallPrep, CallPrepContact } from './api.ts';

/** Stands in every tool file that knows how to talk to the CRM. */
export const BRIDGE_VERSION = 'ymt.call.bridge.1';
export const MAX_TOOL_BYTES = 3_000_000;
/** The longest text a timeline entry takes. */
const MAX_SUMMARY = 5000;

type CallState = Record<string, Json>;

/** What the call ended with, as chosen in the tool: a meeting at a time, or what happens instead. */
export type CallOutcome =
  | { kind: 'booked'; at: string; format: MeetingKind }
  | { kind: 'material' | 'waiting' | 'no_fit' };

/** A message from the frame: it is there, the tool is there, the tool's state changed, or a summary to keep. */
export type FrameMessage =
  | { type: 'frameReady' }
  | { type: 'toolReady' }
  | { type: 'state'; state: CallState }
  | { type: 'summary'; state: CallState; text: string; phone: boolean; outcome: CallOutcome | null };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** A plain copy, without anything JSON cannot hold. */
const plain = (value: Record<string, unknown>) => JSON.parse(JSON.stringify(value)) as CallState;

/** The outcome, or null when the tool names none, or a meeting without a time still ahead. */
function readOutcome(value: unknown, now: Date): CallOutcome | null {
  if (!isRecord(value)) return null;
  const { kind, at, format } = value;
  if (kind === 'material' || kind === 'waiting' || kind === 'no_fit') return { kind };
  const time = kind === 'booked' && typeof at === 'string' ? Date.parse(at) : Number.NaN;
  return time > now.getTime() ? { kind: 'booked', at: new Date(time).toISOString(), format: format === 'in_person' ? 'in_person' : 'video' } : null;
}

/** The message, or null when it is not one of ours. */
export function readMessage(data: unknown, now: Date = new Date()): FrameMessage | null {
  if (!isRecord(data)) return null;
  if (data.ymt === 'frame' && data.type === 'ready') return { type: 'frameReady' };
  if (data.ymt !== 'call') return null;
  if (data.type === 'ready') return { type: 'toolReady' };
  if (!isRecord(data.state)) return null;
  if (data.type === 'state') return { type: 'state', state: plain(data.state) };
  if (data.type === 'summary' && typeof data.text === 'string' && data.text.trim() !== '') {
    return { type: 'summary', state: plain(data.state), text: data.text.trim().slice(0, MAX_SUMMARY), phone: data.mode === 'phone',
      outcome: readOutcome(data.outcome, now) };
  }
  return null;
}

export type ToolProblem = 'type' | 'empty' | 'tooLarge' | 'notConnected';

/** Why this file cannot be the call tool, or null when it can. */
export function toolProblem(file: { name: string; size: number }, html: string): ToolProblem | null {
  if (!/\.html?$/i.test(file.name)) return 'type';
  if (file.size === 0) return 'empty';
  if (file.size > MAX_TOOL_BYTES) return 'tooLarge';
  return html.includes(BRIDGE_VERSION) ? null : 'notConnected';
}

/**
 * The person the call is most likely with, confirmed and not opted out: who the meeting on the card is with, in the order
 * chosen there, then someone of this lead, checked first.
 */
function callContact(contacts: readonly CallPrepContact[], leadId: number | null, attending: readonly number[]): CallPrepContact | null {
  const place = (contact: CallPrepContact) => (attending.includes(contact.id) ? attending.indexOf(contact.id) : attending.length);
  const rank = (contact: CallPrepContact) => (leadId !== null && contact.lead_id === leadId ? 0 : 2) + (contact.verified ? 0 : 1);
  return contacts.filter((contact) => contact.status === 'confirmed' && contact.opted_out_at === null)
    .sort((a, b) => place(a) - place(b) || rank(a) - rank(b) || a.id - b.id)[0] ?? null;
}

const meetingPart = (meeting: CallMeeting | null) => meeting && { id: meeting.id, title: meeting.title, kind: meeting.kind, at: meeting.scheduled_at };

/** The card's meeting, also when it changes while the tool is open: the tool then switches between phone and presentation. */
export function meetingMessage(meeting: CallMeeting | null) {
  return { ymt: 'crm', type: 'meeting', meeting: meetingPart(meeting) } as const;
}

/** A call may begin a little early. */
const EARLY_MS = 60 * 60_000;

/** Whether a summary written now is the summary of this meeting: it is still open on the card, and has begun or is about to. */
export function isHeldNow(meeting: CallMeeting | null, now: Date = new Date()): meeting is CallMeeting {
  return meeting !== null && meeting.status === 'scheduled' && Date.parse(meeting.scheduled_at) - EARLY_MS <= now.getTime();
}

/** What the tool gets when it opens: its own state, or for a new preparation what the CRM knows about the company. */
export function openMessage(prep: CallPrep, caller: string) {
  if (Object.keys(isRecord(prep.state) ? prep.state : {}).length > 0) return { ymt: 'crm', type: 'open', state: prep.state } as const;
  const { company, lead } = prep;
  const attending = (prep.meeting?.attendee_contact_ids ?? []).map(Number);
  const contact = callContact(company.contacts, prep.lead_id, attending);
  return {
    ymt: 'crm',
    type: 'open',
    state: null,
    company: {
      name: company.name, sector: company.sector, hq: company.country,
      revenue_usd: company.revenue_usd_max ?? company.revenue_usd_min, employees: company.employees_max ?? company.employees_min,
    },
    // Someone the card says is coming goes before the person of the call before.
    contact: contact && { name: contact.full_name, role: contact.job_title, phone: contact.phone, email: contact.email, attending: attending.includes(contact.id) },
    language: contact?.preferred_language ?? null,
    target_country: lead?.target_country ?? null,
    service_code: lead?.service_code ?? null,
    notes: [lead?.business_need, lead?.reason_to_act].filter(Boolean).join('\n'),
    caller,
    // The tool takes the details and the goals from the call before, not its answers.
    previous: prep.previous,
  } as const;
}
