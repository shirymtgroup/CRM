// Every read and write of the call preparations and of the call tool they run in (rules R-CALL-*). The tool is one HTML
// page (the live presentation and what to say at each slide), kept in the database because it is the team's own material.

import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/shared/supabase/client.ts';
import { throwIfError, unwrap } from '@/shared/supabase/index.ts';
import type { Json, Tables } from '@/shared/supabase/index.ts';

/** The preparations the list reads; the screen says so when there are more. */
export const PREPS_LIMIT = 200;

// ---------------------------------------------------------------- the tool

export type CallTool = Pick<Tables<'call_tools'>, 'id' | 'file_name' | 'created_at'> & { uploader: { display_name: string } | null };

/** The tool in use, the newest version, without its page; null while none was uploaded. */
export function callToolQuery() {
  return queryOptions({
    queryKey: ['call_tools', 'latest'],
    queryFn: async (): Promise<CallTool | null> => unwrap(await supabase.from('call_tools')
      .select('id, file_name, created_at, uploader:profiles!call_tools_uploaded_by_fkey(display_name)')
      .order('id', { ascending: false }).limit(1).maybeSingle()),
  });
}

/** The page of one version. A version never changes, so it is read once. */
export function callToolPageQuery(id: number) {
  return queryOptions({
    queryKey: ['call_tools', 'page', id],
    staleTime: Infinity,
    queryFn: async (): Promise<string> => {
      const answer = await supabase.from('call_tools').select('html').eq('id', id).single();
      return unwrap(answer).html;
    },
  });
}

export async function uploadCallTool(fileName: string, html: string): Promise<true> {
  const { error } = await supabase.from('call_tools').insert({ file_name: fileName.slice(0, 200), html });
  throwIfError(error);
  return true;
}

// ---------------------------------------------------------------- the preparations

const MEETING_COLUMNS = 'id, title, kind, scheduled_at, status';
/** The phone call or meeting on the card that a preparation is for. */
export type CallMeeting = Pick<Tables<'meetings'>, 'id' | 'title' | 'kind' | 'scheduled_at' | 'status'>;

export type CallPrepRow = Pick<Tables<'call_preps'>, 'id' | 'updated_at' | 'summarised_at'> & {
  company: { id: number; name: string };
  lead: { id: number; business_need: string } | null;
  meeting: CallMeeting | null;
  editor: { display_name: string } | null;
};

/** The preparations of everyone, the last one worked on first. */
export function callPrepsQuery() {
  return queryOptions({
    queryKey: ['call_preps', 'list'],
    queryFn: async (): Promise<CallPrepRow[]> => unwrap(await supabase.from('call_preps')
      .select(`id, updated_at, summarised_at, company:companies(id, name), lead:leads(id, business_need), meeting:meetings(${MEETING_COLUMNS}),
        editor:profiles!call_preps_updated_by_fkey(display_name)`)
      .order('updated_at', { ascending: false }).limit(PREPS_LIMIT)),
  });
}

const DETAIL_COLUMNS = `*,
  company:companies(id, name, sector, country, employees_min, employees_max, revenue_usd_min, revenue_usd_max, industry, description, notes, brief,
    contacts(id, full_name, job_title, email, phone, status, verified, lead_id, opted_out_at, preferred_language)),
  lead:leads(id, business_need, reason_to_act, target_country, service_code, proposed_service),
  meeting:meetings(attendee_contact_ids)`;

export type CallPrepContact = Pick<Tables<'contacts'>,
  'id' | 'full_name' | 'job_title' | 'email' | 'phone' | 'status' | 'verified' | 'lead_id' | 'opted_out_at' | 'preferred_language'>;

export type CallPrep = Tables<'call_preps'> & {
  company: Pick<Tables<'companies'>, 'id' | 'name' | 'sector' | 'country' | 'employees_min' | 'employees_max' | 'revenue_usd_min' | 'revenue_usd_max'
    | 'industry' | 'description' | 'notes' | 'brief'>
    & { contacts: CallPrepContact[] };
  lead: Pick<Tables<'leads'>, 'id' | 'business_need' | 'reason_to_act' | 'target_country' | 'service_code' | 'proposed_service'> | null;
  meeting: Pick<Tables<'meetings'>, 'attendee_contact_ids'> | null;
  /** What was written in the company's last summarised call; read for a preparation that has nothing written in it yet. */
  previous: Json | null;
  /** How someone last reached out to the company, or it to us; read with `previous`. */
  last_channel: string | null;
};

/** One preparation with what the CRM knows about its company; null when there is no such preparation. */
export function callPrepQuery(id: number) {
  return queryOptions({
    queryKey: ['call_preps', 'detail', id],
    // The tool starts from this answer, so an old one would bring back answers someone has changed since.
    gcTime: 0,
    queryFn: async (): Promise<CallPrep | null> => {
      const prep = unwrap<Omit<CallPrep, 'previous' | 'last_channel'> | null>(await supabase.from('call_preps').select(DETAIL_COLUMNS).eq('id', id).maybeSingle());
      if (prep === null) return null;
      if (Object.keys(prep.state).length > 0) return { ...prep, previous: null, last_channel: null };
      const last = unwrap<{ state: Json } | null>(await supabase.from('call_preps').select('state').eq('company_id', prep.company_id)
        .not('summarised_at', 'is', null).order('summarised_at', { ascending: false }).limit(1).maybeSingle());
      const touch = unwrap<{ channel: string } | null>(await supabase.from('activities').select('channel').eq('company_id', prep.company_id)
        .in('channel', ['phone', 'email', 'linkedin']).order('occurred_at', { ascending: false }).limit(1).maybeSingle());
      return { ...prep, previous: last?.state ?? null, last_channel: touch?.channel ?? null };
    },
  });
}

/** The meeting a preparation is for, as the card has it now; null when it has none (rule R-CALL-07). */
export function prepMeetingQuery(prepId: number) {
  return queryOptions({
    queryKey: ['call_preps', 'meeting', prepId],
    queryFn: async (): Promise<CallMeeting | null> => {
      const row = unwrap<{ meeting: CallMeeting | null } | null>(await supabase.from('call_preps').select(`meeting:meetings(${MEETING_COLUMNS})`)
        .eq('id', prepId).maybeSingle());
      return row?.meeting ?? null;
    },
  });
}

/**
 * The preparation to open for a company: the last one that has no summary yet, else a new one. Without a lead, a new
 * one is about the company's newest open lead, if it has any. Returns its id.
 */
export async function openCallPrep(companyId: number, leadId: number | null): Promise<number> {
  let started = supabase.from('call_preps').select('id').eq('company_id', companyId).is('summarised_at', null);
  if (leadId !== null) started = started.eq('lead_id', leadId);
  const current = unwrap<{ id: number } | null>(await started.order('updated_at', { ascending: false }).limit(1).maybeSingle());
  if (current) return current.id;
  const lead = leadId !== null ? { id: leadId } : unwrap<{ id: number } | null>(await supabase.from('leads').select('id').eq('company_id', companyId).eq('status', 'open')
    .order('created_at', { ascending: false }).limit(1).maybeSingle());
  const answer = await supabase.from('call_preps').insert({ company_id: companyId, lead_id: lead?.id ?? null }).select().single();
  return unwrap(answer).id;
}

/** The preparation of one meeting, started when there is none. Returns its id, or null when there is no such meeting. */
export async function openMeetingPrep(meetingId: number): Promise<number | null> {
  const current = unwrap<{ id: number } | null>(await supabase.from('call_preps').select('id').eq('meeting_id', meetingId)
    .order('updated_at', { ascending: false }).limit(1).maybeSingle());
  if (current) return current.id;
  const meeting = unwrap<{ company_id: number | null; lead_id: number | null } | null>(await supabase.from('meetings').select('company_id, lead_id')
    .eq('id', meetingId).maybeSingle());
  if (meeting === null || meeting.company_id === null) return null;
  const answer = await supabase.from('call_preps').insert({ company_id: meeting.company_id, lead_id: meeting.lead_id, meeting_id: meetingId }).select().single();
  return unwrap(answer).id;
}

export interface CallChanges {
  state: Record<string, Json>;
  /** Set when the summary of the call went to the timeline. */
  summarised_at?: string;
}

/** The value with every object's keys in one order: the database gives them back in its own. */
function sorted(value: Json | undefined): Json | undefined {
  if (Array.isArray(value)) return value.map((item) => sorted(item) ?? null);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => [key, sorted(item)]));
}
const sameJson = (a: Json, b: Json) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

export type SaveCall = (changes: CallChanges) => Promise<'saved' | 'conflict'>;

/**
 * Saves one preparation again and again, each time only over the version it saved last. When someone else saved in
 * between the answer is "conflict" and nothing is written. A save whose answer got lost on the way is recognised.
 */
export function callPrepWriter(id: number, version: string): SaveCall {
  let known = version;
  let unanswered: CallChanges | null = null;

  async function write(changes: CallChanges): Promise<boolean> {
    try {
      const row = unwrap<{ updated_at: string } | null>(await supabase.from('call_preps').update(changes).eq('id', id).eq('updated_at', known)
        .select('updated_at').maybeSingle());
      if (row) {
        known = row.updated_at;
        unanswered = null;
      }
      return row !== null;
    } catch (error) {
      unanswered = changes;
      throw error;
    }
  }

  return async (changes) => {
    if (await write(changes)) return 'saved';
    if (unanswered === null) return 'conflict';
    const row = unwrap<{ updated_at: string; state: Json } | null>(await supabase.from('call_preps').select('updated_at, state').eq('id', id).maybeSingle());
    if (row === null || !sameJson(row.state, unanswered.state)) return 'conflict';
    known = row.updated_at;
    return (await write(changes)) ? 'saved' : 'conflict';
  };
}

export async function deleteCallPrep(id: number): Promise<true> {
  const { error } = await supabase.from('call_preps').delete().eq('id', id);
  throwIfError(error);
  return true;
}
