// What the CRM and the call tool say to each other. The tool runs in a closed frame (public/call-tool-frame.html): it
// has no access to the session, the database or the network, and messages are its only way in and out.

import type { MeetingKind } from '@ymt/domain';
import type { Json } from '@/shared/supabase/index.ts';
import { readBrief } from '@/shared/lib/companyBrief.ts';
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
  | { type: 'summary'; state: CallState; text: string; phone: boolean; outcome: CallOutcome | null; person: CallPerson | null };

/** The person as written in the tool; an empty part says nothing. */
export interface CallPerson {
  name: string;
  role: string;
  phone: string;
  email: string;
}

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

function readPerson(value: unknown): CallPerson | null {
  if (!isRecord(value)) return null;
  const part = (key: string) => (typeof value[key] === 'string' ? value[key].trim().slice(0, 200) : '');
  return { name: part('name'), role: part('role'), phone: part('phone'), email: part('email') };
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
      outcome: readOutcome(data.outcome, now), person: readPerson(data.person) };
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

/** The person this preparation is with, as the CRM has them. */
function prepContact(prep: CallPrep) {
  const attending = (prep.meeting?.attendee_contact_ids ?? []).map(Number);
  return { attending, contact: callContact(prep.company.contacts, prep.lead_id, attending) };
}

export interface ContactCorrection {
  id: number;
  name: string;
  changes: Partial<Pick<CallPrepContact, 'job_title' | 'phone' | 'email'>>;
}

/** What the call corrected about someone the CRM knows by that name; null when nothing. */
export function contactCorrection(prep: CallPrep, person: CallPerson | null): ContactCorrection | null {
  const contact = person === null ? undefined : prep.company.contacts.find((each) => each.status === 'confirmed' && each.full_name.trim() === person.name);
  if (person === null || contact === undefined) return null;
  const changes: ContactCorrection['changes'] = {};
  if (person.role !== '' && person.role !== contact.job_title) changes.job_title = person.role;
  if (person.phone !== '' && person.phone !== contact.phone) changes.phone = person.phone;
  if (person.email !== '' && person.email !== contact.email) changes.email = person.email;
  return Object.keys(changes).length > 0 ? { id: contact.id, name: contact.full_name, changes } : null;
}

/** What the CRM knows, for whoever prepares the call. */
function known({ company, lead }: CallPrep) {
  const brief = readBrief(company.brief);
  return {
    need: lead?.business_need, reason: lead?.reason_to_act, service: lead?.proposed_service, industry: company.industry,
    about: brief.about ?? company.description, why: brief.why, question: brief.question, notes: company.notes,
  };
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

/** What the tool gets when it opens: what the CRM knows about the company now, and its own state once there is one. */
export function openMessage(prep: CallPrep, caller: string) {
  const { company, lead } = prep;
  const { attending, contact } = prepContact(prep);
  const begun = Object.keys(isRecord(prep.state) ? prep.state : {}).length > 0;
  return {
    ymt: 'crm',
    type: 'open',
    state: begun ? prep.state : null,
    /** The call is over: its details stay as they were. */
    summarised: prep.summarised_at !== null,
    known: known(prep),
    last_channel: prep.last_channel,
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
