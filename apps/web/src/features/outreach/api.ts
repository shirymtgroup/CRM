// Every read and write of Outreach: the approval queue, the follow-ups that are due, the first-approach choices of a
// lead, a lead's drafts, the do-not-contact list, the outreach settings and the follow-up message templates.
//
// Nothing is ever sent by the system. A person approves a draft, sends it from their own mail, LinkedIn or WhatsApp,
// and marks it sent. Every write is a database function (supabase/migrations/20261209000011_outreach_gates.sql): the
// gates there are the real rules, and a refusal comes back as code 23514 with the blocker codes in DETAIL, which
// these functions turn into an OutreachRefusal the screens can put into words (blockers.ts).
//
// Query keys start with the table they read: ['drafts', ...] for the queue, the follow-ups, the options and a lead's
// drafts; ['exclusions', 'dnc'] for the do-not-contact list; ['settings', 'outreach']; ['message_templates', ...].
// The drafts reads also depend on contacts, leads, exclusions and settings: useRealtimeInvalidation's ALSO_REFRESH.

import { queryOptions } from '@tanstack/react-query';
import { DO_NOT_CONTACT_KINDS, type DraftChannel, type DraftKind, type Language } from '@ymt/domain';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrap, type Json, type SupabaseFailure, type Tables } from '@/shared/supabase/index.ts';

// ---------------------------------------------------------------- refusals

type Answer<Data> = { data: Data; error: null } | { data: null; error: SupabaseFailure };

/** A rule of the database refused the change. `blockers` are its codes, first the one the message is about. */
export class OutreachRefusal extends Error {
  readonly blockers: readonly string[];

  constructor(message: string, blockers: readonly string[]) {
    super(message);
    this.name = 'OutreachRefusal';
    this.blockers = blockers;
  }
}

/** The blocker codes of a refusal's DETAIL ("role_unchecked,no_email"). */
export function blockerCodes(detail: string | null | undefined): string[] {
  return (detail ?? '').split(',').map((code) => code.trim()).filter((code) => code !== '');
}

/** The data of a database function; a rule's refusal (23514) becomes an OutreachRefusal, anything else a SupabaseError. */
export function settle<Data>(answer: Answer<Data>): Data {
  if (answer.error && answer.error.code === '23514') throw new OutreachRefusal(answer.error.message, blockerCodes(answer.error.details));
  return unwrap(answer);
}

// ---------------------------------------------------------------- the approval queue

export type Draft = Tables<'drafts'>;

/** One draft of the queue with its lead, company, contact and what stops its next step now. */
export interface QueueDraft {
  id: number;
  kind: DraftKind | string;
  channel: DraftChannel | string;
  status: string;
  language: string;
  subject: string | null;
  content: string;
  original_content: string | null;
  edited: boolean;
  recipient_email: string | null;
  recipient_phone: string | null;
  recipient_linkedin: string | null;
  created_by: string | null;
  created_by_name: string | null;
  via_agent: boolean;
  created_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  sent_by: string | null;
  sent_at: string | null;
  lead_id: number | null;
  lead_title: string | null;
  lead_status: string | null;
  lead_owner_id: string | null;
  lead_owner_name: string | null;
  company_id: number | null;
  company_name: string | null;
  contact_id: number | null;
  contact_name: string | null;
  contact_job_title: string | null;
  recipient_country: string | null;
  /** What stops the next step now: approving a pending draft, marking an approved one sent. Empty: nothing. */
  blockers: string[];
}

/** The statuses the screen asks for together: what waits (to approve, to send), and the two histories. */
export const WAITING_STATUSES = ['pending', 'approved'] as const;
export const QUEUE_LIMIT = 300;

type QueueRow = { [Key in keyof Omit<QueueDraft, 'id'>]: QueueDraft[Key] | null } & { draft_id: number };

export function toQueueDraft(row: QueueRow): QueueDraft {
  return {
    id: row.draft_id,
    kind: row.kind ?? '',
    channel: row.channel ?? '',
    status: row.status ?? '',
    language: row.language ?? 'en',
    subject: row.subject ?? null,
    content: row.content ?? '',
    original_content: row.original_content ?? null,
    edited: row.edited ?? false,
    recipient_email: row.recipient_email ?? null,
    recipient_phone: row.recipient_phone ?? null,
    recipient_linkedin: row.recipient_linkedin ?? null,
    created_by: row.created_by ?? null,
    created_by_name: row.created_by_name ?? null,
    via_agent: row.via_agent ?? false,
    created_at: row.created_at ?? '',
    reviewed_by: row.reviewed_by ?? null,
    reviewed_at: row.reviewed_at ?? null,
    review_note: row.review_note ?? null,
    sent_by: row.sent_by ?? null,
    sent_at: row.sent_at ?? null,
    lead_id: row.lead_id ?? null,
    lead_title: row.lead_title ?? null,
    lead_status: row.lead_status ?? null,
    lead_owner_id: row.lead_owner_id ?? null,
    lead_owner_name: row.lead_owner_name ?? null,
    company_id: row.company_id ?? null,
    company_name: row.company_name ?? null,
    contact_id: row.contact_id ?? null,
    contact_name: row.contact_name ?? null,
    contact_job_title: row.contact_job_title ?? null,
    recipient_country: row.recipient_country ?? null,
    blockers: row.blockers ?? [],
  };
}

/** Drafts of the given statuses, newest first, each with the blockers of its next step (rules R-OUT-13, R-OUT-15). */
export function outreachQueueQuery(statuses: readonly string[]) {
  return queryOptions({
    queryKey: ['drafts', 'queue', [...statuses]],
    queryFn: async (): Promise<QueueDraft[]> => {
      const rows = settle(await supabase.rpc('outreach_queue', { p_statuses: [...statuses], p_limit: QUEUE_LIMIT }));
      return (rows as QueueRow[]).map(toQueueDraft);
    },
  });
}

/** A draft waits for this person: on a lead they own, or written by them (or their agent) for a lead nobody owns. */
export function isMine(draft: Pick<QueueDraft, 'lead_owner_id' | 'created_by'>, me: string): boolean {
  return draft.lead_owner_id === null ? draft.created_by === me : draft.lead_owner_id === me;
}

export interface WaitingCounts {
  approve: number;
  send: number;
}

/** How many drafts wait for this person to approve and to send: the Outreach badge and the Today tile. */
export function myWaitingQuery(me: string) {
  return queryOptions({
    ...outreachQueueQuery(WAITING_STATUSES),
    select: (drafts: QueueDraft[]): WaitingCounts => {
      const mine = drafts.filter((draft) => isMine(draft, me));
      return { approve: mine.filter((draft) => draft.status === 'pending').length, send: mine.filter((draft) => draft.status === 'approved').length };
    },
  });
}

// ---------------------------------------------------------------- follow-ups

export interface FollowupDue {
  contact_id: number;
  contact_name: string | null;
  company_id: number | null;
  company_name: string | null;
  lead_id: number | null;
  lead_owner_id: string | null;
  first_approach_id: number;
  channel: string;
  /** The number this follow-up would be, of `max`. */
  number: number;
  max: number;
  last_sent_at: string | null;
  due_at: string | null;
  /** The recipient gate on the first approach's channel; empty when the follow-up can be written. */
  blockers: string[];
}

/** The people a follow-up is due to now, earliest first (rules R-FUP-05, R-FUP-10). With an owner: only their leads. */
export function followupsDueQuery(ownerId: string | null) {
  return queryOptions({
    queryKey: ['drafts', 'followups', ownerId],
    queryFn: async (): Promise<FollowupDue[]> => {
      const rows = settle(await supabase.rpc('followups_due', ownerId === null ? {} : { p_owner_id: ownerId }));
      return rows.map((row) => ({ ...row, blockers: row.blockers ?? [] }));
    },
  });
}

/** What a follow-up's text needs: the person's language and name, the lead's need. */
export interface FollowupContext {
  contact: Pick<Tables<'contacts'>, 'id' | 'full_name' | 'preferred_language'> | null;
  lead: Pick<Tables<'leads'>, 'id' | 'business_need'> | null;
}

export function followupContextQuery(contactId: number, leadId: number | null) {
  return queryOptions({
    queryKey: ['contacts', 'followup', contactId, leadId],
    queryFn: async (): Promise<FollowupContext> => {
      const [contact, lead] = await Promise.all([
        supabase.from('contacts').select('id, full_name, preferred_language').eq('id', contactId).maybeSingle(),
        leadId === null ? Promise.resolve({ data: null, error: null }) : supabase.from('leads').select('id, business_need').eq('id', leadId).maybeSingle(),
      ]);
      return { contact: unwrap(contact), lead: unwrap(lead) };
    },
  });
}

// ---------------------------------------------------------------- a lead: who can be written to, and its drafts

export interface ApproachOption {
  contact_id: number;
  full_name: string | null;
  job_title: string | null;
  recipient_country: string | null;
  channel: string;
  /** Why a first approach to this person on this channel is not allowed now; empty when it is (rule R-LEG-13). */
  blockers: string[];
}

/** Per confirmed person of the lead's company and per channel, what stops a first approach. Role-checked people first. */
export function firstApproachOptionsQuery(leadId: number) {
  return queryOptions({
    queryKey: ['drafts', 'options', leadId],
    queryFn: async (): Promise<ApproachOption[]> => {
      const rows = settle(await supabase.rpc('first_approach_options', { p_lead_id: leadId }));
      return rows.map((row) => ({ ...row, full_name: row.full_name ?? null, job_title: row.job_title ?? null, recipient_country: row.recipient_country ?? null,
        blockers: row.blockers ?? [] }));
    },
  });
}

export type LeadDraft = Pick<Draft, 'id' | 'kind' | 'channel' | 'status' | 'subject' | 'content' | 'created_at' | 'reviewed_at' | 'review_note' | 'sent_at'
  | 'via_agent'> & { contact: Pick<Tables<'contacts'>, 'id' | 'full_name'> | null };

/** The drafts written for one lead, newest first. */
export function leadDraftsQuery(leadId: number) {
  return queryOptions({
    queryKey: ['drafts', 'lead', leadId],
    queryFn: async (): Promise<LeadDraft[]> => unwrap(await supabase.from('drafts')
      .select('id, kind, channel, status, subject, content, created_at, reviewed_at, review_note, sent_at, via_agent, contact:contacts(id, full_name)')
      .eq('lead_id', leadId).order('created_at', { ascending: false }).order('id', { ascending: false })),
  });
}

// ---------------------------------------------------------------- writing drafts and moving them on

export type NewDraft =
  | { kind: 'first_approach'; lead_id: number; contact_id: number; channel: DraftChannel; language: Language; subject?: string; content: string }
  | { kind: 'approach_followup'; contact_id: number; lead_id?: number; language: Language; subject?: string; content: string };

/**
 * A new pending draft (rules R-OUT-01 to R-OUT-11, R-FUP-01 to R-FUP-08). The database adds the opt-out sentence and,
 * for a recipient in Israel, the mark "פרסומת". A subject goes only with an e-mail; an empty one is left out.
 */
export async function createDraft(input: NewDraft): Promise<Draft> {
  const { subject, ...rest } = input;
  const payload: Record<string, Json> = { ...rest };
  if (subject !== undefined && subject.trim() !== '') payload.subject = subject;
  return settle(await supabase.rpc('create_draft', { p_draft: payload }));
}

/** Changes the subject or the text of a pending draft; the first text stays as the original (rule R-OUT-12). */
export async function updateDraft(id: number, changes: { subject?: string; content?: string }): Promise<Draft> {
  return settle(await supabase.rpc('update_draft', { p_draft_id: id, ...(changes.subject === undefined ? {} : { p_subject: changes.subject }),
    ...(changes.content === undefined ? {} : { p_content: changes.content }) }));
}

/** Rule R-OUT-13: the recipient gate and the message check run now. */
export async function approveDraft(id: number, note?: string): Promise<Draft> {
  return settle(await supabase.rpc('approve_draft', { p_draft_id: id, ...(note && note.trim() !== '' ? { p_note: note } : {}) }));
}

/** Rule R-OUT-14: a note is required. */
export async function rejectDraft(id: number, note: string): Promise<Draft> {
  return settle(await supabase.rpc('reject_draft', { p_draft_id: id, p_note: note }));
}

/** Rules R-OUT-15 to R-OUT-17: the person sent it themselves; without a time, now. */
export async function markDraftSent(id: number, sentAt?: string): Promise<Draft> {
  return settle(await supabase.rpc('mark_draft_sent', { p_draft_id: id, ...(sentAt === undefined ? {} : { p_sent_at: sentAt }) }));
}

/** Rule R-OUT-18: approves a pending draft and marks it sent, with every check of both. */
export async function approveAndMarkDraftSent(id: number): Promise<Draft> {
  return settle(await supabase.rpc('approve_and_mark_draft_sent', { p_draft_id: id }));
}

/** Rule R-FUP-09: a follow-up the person already sent outside the CRM is logged, so the count moves on. */
export async function logSentMessage(contactId: number, sentAt?: string): Promise<Draft> {
  return settle(await supabase.rpc('log_sent_message', { p_contact_id: contactId, ...(sentAt === undefined ? {} : { p_sent_at: sentAt }) }));
}

// ---------------------------------------------------------------- do-not-contact

export type DoNotContactKind = (typeof DO_NOT_CONTACT_KINDS)[number];
export type DoNotContactEntry = Tables<'exclusions'> & { creator: { display_name: string } | null };
const PAGE = 1000;

/** The addresses not to contact, newest first (rule R-DNC-01). */
export function doNotContactQuery() {
  return queryOptions({
    queryKey: ['exclusions', 'dnc'],
    queryFn: async (): Promise<DoNotContactEntry[]> => {
      const rows: DoNotContactEntry[] = [];
      for (let from = 0; ; from += PAGE) {
        const page: DoNotContactEntry[] = unwrap(await supabase.from('exclusions').select('*, creator:profiles!exclusions_created_by_fkey(display_name)')
          .in('kind', [...DO_NOT_CONTACT_KINDS]).order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, from + PAGE - 1));
        rows.push(...page);
        if (page.length < PAGE) break;
      }
      return rows;
    },
  });
}

/** Rules R-DNC-02, R-DNC-03: the database normalises the value and refuses one that is already listed. */
export async function addDoNotContact(input: { kind: DoNotContactKind; value: string; reason: string }): Promise<Tables<'exclusions'>> {
  return settle(await supabase.rpc('add_do_not_contact', { p_kind: input.kind, p_value: input.value, ...(input.reason.trim() === '' ? {} : { p_reason: input.reason }) }));
}

/** Rule R-DNC-04: a person removes an address. */
export async function removeDoNotContact(id: number): Promise<Tables<'exclusions'>> {
  return settle(await supabase.rpc('remove_do_not_contact', { p_id: id }));
}

// ---------------------------------------------------------------- settings and message templates

export interface OutreachSettings {
  company_name: string;
  stale_days: number;
  max_followups: number;
  followup_after_days: number;
  cleared_countries: string[];
  opt_out_he: string;
  opt_out_en: string;
}

/** The limits the database checks (rules R-SET-01, R-FUP-11, R-ORS-01, R-ORS-02). */
export const SETTING_LIMITS = {
  company_name: 120, stale_days: [1, 365], max_followups: [1, 3], followup_after_days: [1, 60], countries: 100, country: 80, opt_out: 300,
} as const;

const textOf = (value: Json | undefined): string => (typeof value === 'string' ? value : '');
const numberOf = (value: Json | undefined): number => (typeof value === 'number' ? value : Number(value ?? 0) || 0);

export function toOutreachSettings(value: Json): OutreachSettings {
  const object = typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {};
  const countries = object.cleared_countries;
  return {
    company_name: textOf(object.company_name),
    stale_days: numberOf(object.stale_days),
    max_followups: numberOf(object.max_followups),
    followup_after_days: numberOf(object.followup_after_days),
    cleared_countries: Array.isArray(countries) ? countries.flatMap((country) => (typeof country === 'string' ? [country] : [])) : [],
    opt_out_he: textOf(object.opt_out_he),
    opt_out_en: textOf(object.opt_out_en),
  };
}

export function outreachSettingsQuery() {
  return queryOptions({
    queryKey: ['settings', 'outreach'],
    queryFn: async (): Promise<OutreachSettings> => toOutreachSettings(settle(await supabase.rpc('outreach_settings'))),
  });
}

/** Saves the settings that changed; an absent key keeps its value. Returns the settings as they are now. */
export async function saveOutreachSettings(changes: Partial<OutreachSettings>): Promise<OutreachSettings> {
  return toOutreachSettings(settle(await supabase.rpc('save_outreach_settings', { p_settings: changes as Record<string, Json> })));
}

export type MessageTemplate = Tables<'message_templates'>;

/** The follow-up texts, one per language. */
export function messageTemplatesQuery() {
  return queryOptions({
    queryKey: ['message_templates', 'approach_followup'],
    queryFn: async (): Promise<MessageTemplate[]> => unwrap(await supabase.from('message_templates').select('*').eq('kind', 'approach_followup').order('language')),
  });
}

export async function saveMessageTemplate(input: { language: Language; name: string; subject: string; body: string }): Promise<MessageTemplate> {
  return settle(await supabase.rpc('save_message_template', {
    p_kind: 'approach_followup', p_language: input.language, p_name: input.name, p_subject: input.subject, p_body: input.body,
  }));
}
