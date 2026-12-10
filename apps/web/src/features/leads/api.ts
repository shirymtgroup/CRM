// Every read and write of leads: a lead is one record from the find (or the hand-made start) to the close. Accepted
// leads move through three hand-set stages; closing and reopening go through the database functions, which also write
// the timeline note and keep the excluded list.

import { queryOptions } from '@tanstack/react-query';
import type { CloseReason, DEAL_MODELS, LeadStage, NEED_TYPES } from '@ymt/domain';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrap } from '@/shared/supabase/index.ts';
import type { Tables } from '@/shared/supabase/index.ts';

export type Lead = Tables<'leads'>;
export type DealModel = (typeof DEAL_MODELS)[number];
export type NeedType = (typeof NEED_TYPES)[number];

type PersonName = Pick<Tables<'profiles'>, 'id' | 'display_name'>;

/** A lead with what its page shows beside the lead itself. Its timeline and tasks are read by their own features. */
export type LeadDetail = Lead & {
  company: Pick<Tables<'companies'>, 'id' | 'name' | 'industry' | 'country' | 'is_client'>;
  owner: PersonName | null;
  /** The drafts written for the lead: the follow-ups sent are counted from them. */
  drafts: Pick<Tables<'drafts'>, 'id' | 'kind' | 'status' | 'sent_at'>[];
};

/** A lead as a company's page lists it. */
export type CompanyLead = Pick<Lead, 'id' | 'status' | 'stage' | 'origin' | 'business_need' | 'target_country' | 'deal_model'
  | 'expected_value_usd' | 'via_agent' | 'created_at'>;

/** A lead made by hand: no research behind it, open at the first stage, owned by the person who makes it. */
export interface LeadInput {
  company_id: number;
  /** What the company needs; also the lead's title. */
  business_need: string;
  target_country: string;
  need_type: NeedType;
  deal_model: DealModel;
  expected_value_usd?: number;
}

/** What the page of a lead may change. Stage and status have their own functions. */
export type LeadChanges = Partial<Pick<Lead, 'business_need' | 'deal_model' | 'expected_value_usd' | 'actual_revenue_usd' | 'owner_id'>>;

export const CLOSE_NOTE_MAX = 1000;

/** How a lead is closed: lost needs a reason, won has none (the database refuses anything else). */
export type LeadClosing =
  | { outcome: 'won'; note?: string | null }
  | { outcome: 'lost'; reason: CloseReason; note?: string | null; /** Put the company on the excluded list. */ dontSuggest: boolean };

const DETAIL_COLUMNS = `*, company:companies(id, name, industry, country, is_client), owner:profiles!leads_owner_id_fkey(id, display_name),
  drafts(id, kind, status, sent_at)`;

/** A lead with its company, owner and drafts; null when there is no such lead. */
export function leadDetailQuery(id: number) {
  return queryOptions({
    queryKey: ['leads', 'detail', id],
    queryFn: async (): Promise<LeadDetail | null> => unwrap(await supabase.from('leads').select(DETAIL_COLUMNS).eq('id', id).maybeSingle()),
  });
}

/** Makes a lead by hand. The database makes the signed-in person its owner and starts the stage clock. */
export async function createLead(input: LeadInput): Promise<Lead> {
  const answer = await supabase.from('leads').insert({
    company_id: input.company_id,
    origin: 'manual',
    status: 'open',
    stage: 'approach',
    business_need: input.business_need.trim(),
    target_country: input.target_country.trim(),
    need_type: input.need_type,
    deal_model: input.deal_model,
    expected_value_usd: input.expected_value_usd ?? 0,
  }).select().single();
  return unwrap(answer);
}

export async function updateLead(id: number, changes: LeadChanges): Promise<Lead> {
  const answer = await supabase.from('leads').update(changes).eq('id', id).select().single();
  return unwrap(answer);
}

/** Moves an open lead to another stage. The database writes the timeline note (rules R-DEAL-04, R-DEAL-05). */
export async function setLeadStage(id: number, stage: LeadStage): Promise<Lead> {
  const row = unwrap(await supabase.from('leads').update({ stage }).eq('id', id).eq('status', 'open').select().maybeSingle());
  if (row === null) throw new Error('Only an open lead can change its stage.');
  return row;
}

/**
 * Closes an open lead as won or lost. The database writes the timeline note and, for a lost lead with `dontSuggest`
 * (or the reason "not relevant"), excludes the company from later searches.
 */
export async function closeLead(id: number, closing: LeadClosing): Promise<Lead> {
  const note = closing.note?.trim() ?? '';
  if (note.length > CLOSE_NOTE_MAX) throw new Error(`The note is longer than ${CLOSE_NOTE_MAX} characters.`);
  return unwrap(await supabase.rpc('close_lead', {
    p_lead_id: id,
    p_outcome: closing.outcome,
    ...(closing.outcome === 'lost' ? { p_reason: closing.reason, p_dont_suggest: closing.dontSuggest } : {}),
    ...(note === '' ? {} : { p_note: note }),
  }));
}

/** Reopens a closed lead at the stage it had; the database clears the closing and writes the timeline note (rule R-DEAL-13). */
export async function reopenLead(id: number): Promise<Lead> {
  return unwrap(await supabase.rpc('reopen_lead', { p_lead_id: id }));
}
