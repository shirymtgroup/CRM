// Every read and write of leads: a lead is one record from the find (or the hand-made start) to the close. Accepted
// leads move through three hand-set stages; closing and reopening go through the database functions, which also write
// the timeline note and keep the excluded list.

import { queryOptions } from '@tanstack/react-query';
import type { CloseReason, DEAL_MODELS, LeadStage, NEED_TYPES, REJECT_REASONS } from '@ymt/domain';
import { supabase } from '@/shared/supabase/client.ts';
import { throwIfError, unwrap } from '@/shared/supabase/index.ts';
import type { Json, Tables } from '@/shared/supabase/index.ts';

export type Lead = Tables<'leads'>;
export type DealModel = (typeof DEAL_MODELS)[number];
export type NeedType = (typeof NEED_TYPES)[number];
export type RejectReason = (typeof REJECT_REASONS)[number];

type PersonName = Pick<Tables<'profiles'>, 'id' | 'display_name'>;

/** A lead with what its page shows beside the lead itself. Its timeline and tasks are read by their own features. */
export type LeadDetail = Lead & {
  company: Pick<Tables<'companies'>, 'id' | 'name' | 'kind' | 'industry' | 'country' | 'is_client'>;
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
export type LeadChanges = Partial<Pick<Lead, 'business_need' | 'target_country' | 'deal_model' | 'expected_value_usd' | 'actual_revenue_usd' | 'owner_id'>>;

export const CLOSE_NOTE_MAX = 1000;

/** How a lead is closed: lost needs a reason, won has none (the database refuses anything else). */
export type LeadClosing =
  | { outcome: 'won'; note?: string | null }
  | { outcome: 'lost'; reason: CloseReason; note?: string | null; /** Put the company on the excluded list. */ dontSuggest: boolean };

const DETAIL_COLUMNS = `*, company:companies(id, name, kind, industry, country, is_client), owner:profiles!leads_owner_id_fkey(id, display_name),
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

/** Steps a person may set by hand (rules R-FLOW-20 to R-FLOW-26); "lost" goes through closeLead. */
export const LEAD_STEPS = ['review', 'approved', 'meeting', 'quote', 'won', 'rejected', 'deferred'] as const;
export type LeadStep = (typeof LEAD_STEPS)[number];
/** Steps that make the lead an accepted one, and so need an owner. */
export const OWNED_STEPS: readonly LeadStep[] = ['approved', 'meeting', 'quote', 'won'];
export const STEP_NOTE_MAX = 1000;

/**
 * Sets a lead's step by hand. The database does the rest: back to review clears the decision; rejected excludes the
 * company from later searches; deferred comes back in 90 days; approved, meeting, quote and won need an owner.
 */
export async function setLeadStep(id: number, step: LeadStep, note?: string): Promise<Lead> {
  const text = note?.trim() ?? '';
  if (text.length > STEP_NOTE_MAX) throw new Error(`The note is longer than ${STEP_NOTE_MAX} characters.`);
  return unwrap(await supabase.rpc('set_lead_step', { p_lead_id: id, p_step: step, ...(text === '' ? {} : { p_note: text }) }));
}

/** Records that the connection request on LinkedIn was accepted: the first message is next (rule R-FLOW-28). */
export async function markInviteAccepted(companyId: number): Promise<Lead> {
  return unwrap(await supabase.rpc('set_tracker_status', { p_company_id: companyId, p_status: 'invite_accepted' }));
}

/** Records when the company replied (an accepted lead only, not in the future); null clears it. */
export async function recordLeadReply(id: number, repliedAt: string | null): Promise<Lead> {
  // The generated types say text; the database takes null for "no reply".
  return unwrap(await supabase.rpc('record_lead_reply', { p_lead_id: id, p_replied_at: repliedAt as string }));
}

// ---------------------------------------------------------------- evidence, score inputs and the review decision

type PersonRef = Pick<Tables<'profiles'>, 'id' | 'display_name'>;
export type EvidenceSourceRef = Pick<Tables<'evidence_sources'>, 'id' | 'url' | 'title' | 'published_on' | 'kind'>;
/** One fact about the company with the page that states it. */
export type CompanyFact = Pick<Tables<'evidence_facts'>, 'id' | 'field' | 'value' | 'quote' | 'checked_at'> & {
  source: Pick<Tables<'evidence_sources'>, 'url' | 'published_on'> | null;
};
export type EvidenceCompany = Pick<Tables<'companies'>, 'id' | 'name' | 'industry' | 'sector' | 'subsector' | 'country' | 'website'
  | 'employees_min' | 'employees_max' | 'revenue_usd_min' | 'revenue_usd_max' | 'israel_connection' | 'export_proof' | 'markets' | 'description'
  | 'customer_markets' | 'brief'> & {
  /** Entries of the lists the company is on: excluded by YMT (kind "company"), or on SHEPHA's list. */
  excluded: Pick<Tables<'exclusions'>, 'id' | 'kind'>[];
  /** Every person of the company: confirmed, suggested and dismissed. */
  contacts: Tables<'contacts'>[];
  facts: CompanyFact[];
};

/** The lead columns the review and the evidence sections show. */
type EvidenceLeadColumns = Pick<Lead, 'id' | 'company_id' | 'status' | 'owner_id' | 'origin' | 'target_country' | 'need_type' | 'business_need'
  | 'reason_to_act' | 'proposed_service' | 'evidence_date' | 'evidence_quote' | 'evidence_check' | 'verdict' | 'verdict_reason' | 'trigger_kind'
  | 'trigger_live' | 'trigger_checked_at' | 'subsector_fit' | 'service_code' | 'originator' | 'defer_until' | 'decision_reason' | 'decision_note'
  | 'decided_at' | 'opened_at' | 'via_agent' | 'created_at'>;

/** A lead with what is needed to judge it: the evidence, the company's facts and people, the template and who decided. */
export type LeadEvidence = EvidenceLeadColumns & {
  /** Warnings set when the lead was found (LEAD_FLAGS); read from the stored list. */
  flags: string[];
  /** Facts no source states. */
  unknowns: string[];
  owner: PersonRef | null;
  decider: PersonRef | null;
  source: EvidenceSourceRef | null;
  template: Pick<Tables<'search_templates'>, 'id' | 'code' | 'name'> | null;
  version: { id: number; version: number; service_codes: string[] } | null;
  company: EvidenceCompany;
};

/** One line of the catalogue, as the score and the offering label need it. */
export type Offering = Pick<Tables<'offerings'>, 'code' | 'line' | 'name_en' | 'name_he' | 'status'>;

type RawEvidenceRow = EvidenceLeadColumns & {
  flags: Json;
  unknowns: Json;
  owner: PersonRef | null;
  decider: PersonRef | null;
  source: EvidenceSourceRef | null;
  template: Pick<Tables<'search_templates'>, 'id' | 'code' | 'name'> | null;
  version: { id: number; version: number; service_codes: Json } | null;
  company: EvidenceCompany;
};

export const EVIDENCE_COLUMNS = `id, company_id, status, owner_id, origin, target_country, need_type, business_need, reason_to_act, proposed_service,
  evidence_date, evidence_quote, evidence_check, verdict, verdict_reason, trigger_kind, trigger_live, trigger_checked_at, subsector_fit, service_code,
  originator, unknowns, flags, defer_until, decision_reason, decision_note, decided_at, opened_at, via_agent, created_at,
  owner:profiles!leads_owner_id_fkey(id, display_name),
  decider:profiles!leads_decided_by_fkey(id, display_name),
  source:evidence_sources(id, url, title, published_on, kind),
  template:search_templates(id, code, name),
  version:search_template_versions(id, version, service_codes),
  company:companies(id, name, industry, sector, subsector, country, website, employees_min, employees_max, revenue_usd_min, revenue_usd_max,
    israel_connection, export_proof, markets, description, customer_markets, brief,
    excluded:exclusions(id, kind),
    contacts(*),
    facts:evidence_facts(id, field, value, quote, checked_at, source:evidence_sources(url, published_on)))`;

/** The texts of a stored jsonb list; anything else in it is left out. */
export function textList(value: Json | undefined): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim() !== '') : [];
}

/** The stored lists of a row read as text lists. */
export function toLeadEvidence(row: RawEvidenceRow): LeadEvidence {
  return {
    ...row,
    flags: textList(row.flags),
    unknowns: textList(row.unknowns),
    version: row.version ? { ...row.version, service_codes: textList(row.version.service_codes) } : null,
  };
}

/** One lead with its evidence, company facts and people; null when there is no such lead. */
export function leadEvidenceQuery(id: number) {
  return queryOptions({
    queryKey: ['leads', 'evidence', id],
    queryFn: async (): Promise<LeadEvidence | null> => {
      const row: RawEvidenceRow | null = unwrap(await supabase.from('leads').select(EVIDENCE_COLUMNS).eq('id', id).maybeSingle());
      return row === null ? null : toLeadEvidence(row);
    },
  });
}

/** Leads in the given statuses with their evidence, at most `limit`. The review queue orders them itself (by score). */
export async function fetchLeadsWithEvidence(statuses: readonly string[], limit: number): Promise<LeadEvidence[]> {
  const rows: RawEvidenceRow[] = unwrap(await supabase.from('leads').select(EVIDENCE_COLUMNS).in('status', [...statuses])
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit));
  return rows.map(toLeadEvidence);
}

/** The catalogue of offerings, in its own order. Small and rarely changed. */
export function offeringsQuery() {
  return queryOptions({
    queryKey: ['offerings', 'list'],
    queryFn: async (): Promise<Offering[]> => unwrap(await supabase.from('offerings').select('code, line, name_en, name_he, status').order('sort')),
    staleTime: 10 * 60_000,
  });
}

/** The decisions as the database takes them (rules R-REV-04 to R-REV-07). */
export type LeadDecision =
  | { decision: 'accept'; note?: string }
  | { decision: 'verify'; note: string }
  | { decision: 'defer'; note: string; /** YYYY-MM-DD, after today. */ deferUntil: string }
  | { decision: 'reject'; reason: RejectReason; note?: string };

/**
 * Decides a lead in review through the database, which opens it, makes the verify or come-back task, or excludes the
 * company. The database also refuses a lead without an owner and a decision that breaks a rule; see `decisionProblem`.
 */
export async function decideLead(id: number, choice: LeadDecision): Promise<Lead> {
  const note = choice.note?.trim() ?? '';
  return unwrap(await supabase.rpc('decide_lead', {
    p_lead_id: id,
    p_decision: choice.decision,
    ...(choice.decision === 'reject' ? { p_reason: choice.reason } : {}),
    ...(note === '' ? {} : { p_note: note }),
    ...(choice.decision === 'defer' ? { p_defer_until: choice.deferUntil } : {}),
  }));
}

/** Gives the lead its owner; a lead waiting for one (manual_assignment) goes to the review queue (rule R-REV-02). */
export async function assignLead(id: number, ownerId: string): Promise<Lead> {
  return unwrap(await supabase.rpc('assign_lead', { p_lead_id: id, p_owner_id: ownerId }));
}

/** Kinds of trigger whose page can be checked as still live (a job posting, a distributor search). */
export const LIVE_TRIGGER_KINDS: readonly string[] = ['job_posting', 'distributor_search'];

/** Records whether the trigger's page (a job posting, a distributor search) is still live, as checked now. */
export async function setTriggerLive(id: number, live: boolean): Promise<Lead> {
  return unwrap(await supabase.rpc('set_trigger_live', { p_lead_id: id, p_live: live }));
}

/**
 * Notes when a lead in review was first opened, so the decision can store how long the review took (rules R-REV-09,
 * R-VIEW-02). The database stores it once, and only when the owner opens a lead that waits for review.
 */
export async function markLeadOpened(id: number): Promise<void> {
  const { error } = await supabase.rpc('open_lead_for_review', { p_lead_id: id });
  throwIfError(error);
}
