// Every read and write of companies.

import { queryOptions } from '@tanstack/react-query';
import { MARKETS, MARKET_FITS, MARKET_STATUSES, REAPPROACH, boardStatus, currentLead, normalizeDomain, type TrackerStatus } from '@ymt/domain';
import { assignLead, type Lead } from '@/features/leads/index.ts';
import { createTask, markTasksDone, setTaskDueDate, type Task } from '@/features/tasks/index.ts';
import { supabase } from '@/shared/supabase/client.ts';
import { throwIfError, unwrap } from '@/shared/supabase/index.ts';
import type { Json } from '@/shared/supabase/index.ts';
import { lastTouch, pickNextStep } from './board/model.ts';
import type {
  Company, CompanyBoardChanges, CompanyDetail, CompanyDuplicate, CompanyFilters, CompanyInput, CompanyListRow, CompanyMarketInput, CompanyMarkets,
  MandateOption, MarketEntry,
} from './types.ts';

export const COMPANY_LIST_LIMIT = 500;

const LIST_COLUMNS = `id, name, industry, country, website, employees_min, employees_max, revenue_usd_min, revenue_usd_max, is_client, origin,
  updated_at, markets, description, notes, reapproach, original_disqualification, search_template_codes, outreach_owner_id`;
// Rule R-CO-05: a company found by research is listed only once one of its leads is accepted. The accepted leads are
// embedded (see the filter on `accepted_leads.status`), and a research company without one is filtered out by the
// database. Companies added by hand always show.
const ACCEPTED_LEADS = 'accepted_leads:leads(id)';
const ACCEPTED = ['open', 'won', 'lost'];
const VISIBLE = 'origin.eq.manual,accepted_leads.not.is.null';
// What the list shows beside the company itself: its confirmed people who did not opt out (role-checked first; rule R-DNC-09), its open leads, every lead
// (the board's status and owner come from the current one), its open tasks (the next step) and its outbound activities
// (the touches).
const LIST_EXTRAS = `people:contacts(id, full_name, job_title, email, phone, linkedin_url), open_leads:leads(expected_value_usd, last_activity_at),
  board_leads:leads(id, status, stage, close_reason, approach_step, owner_id, close_note, created_at),
  open_tasks:tasks(id, description, due_date, assignee_id), outbound:activities(occurred_at)`;

const isObject = (value: Json | undefined): value is { [key: string]: Json | undefined } => (
  typeof value === 'object' && value !== null && !Array.isArray(value));
const textOrNull = (value: Json | undefined): string | null => (typeof value === 'string' ? value : null);

/** The markets stored on a company (jsonb keyed by market), the known ones only; an entry with an unknown value is left out. */
export function readMarkets(value: Json): CompanyMarkets {
  const markets: CompanyMarkets = {};
  if (!isObject(value)) return markets;
  for (const market of MARKETS) {
    const entry = value[market];
    if (!isObject(entry)) continue;
    const status = MARKET_STATUSES.find((item) => item === entry.status);
    const fit = MARKET_FITS.find((item) => item === entry.fit);
    if (status === undefined || fit === undefined) continue;
    markets[market] = { status, fit, note: textOrNull(entry.note), source_url: textOrNull(entry.source_url), checked_at: textOrNull(entry.checked_at) };
  }
  return markets;
}

/** What a person typed, without the characters that have a meaning in an `ilike`: `_` stands for any one character. */
const literal = (text: string): string => text.trim().replace(/["\\%*]/g, '_');

/**
 * A `*text*` pattern for an `ilike` inside `.or()`. The characters that have a meaning there (quote, backslash and the
 * wildcards % and *) are replaced by `_`, which matches any one character, so what a person types cannot break the filter.
 */
export function containsPattern(text: string): string {
  return `"*${literal(text)}*"`;
}

/** A `text*` pattern for `.ilike()`: names that begin with what was typed. */
export function startsWithPattern(text: string): string {
  return `${literal(text)}%`;
}

/** Companies sorted by name, at most 500. Filtered by the database, rule R-CO-05 included. */
export function companiesListQuery(filters: CompanyFilters = {}) {
  const search = filters.search?.trim() ?? '';
  const industry = filters.industry ?? '';
  const clientsOnly = filters.clientsOnly ?? false;
  return queryOptions({
    queryKey: ['companies', 'list', { search, industry, clientsOnly }],
    queryFn: async (): Promise<CompanyListRow[]> => {
      let query = supabase.from('companies')
        .select(`${LIST_COLUMNS}, verified_contacts:contacts(count), ${ACCEPTED_LEADS}, ${LIST_EXTRAS}`)
        .eq('verified_contacts.verified', true)
        .eq('verified_contacts.status', 'confirmed')
        .in('accepted_leads.status', ACCEPTED)
        .eq('people.status', 'confirmed')
        .is('people.opted_out_at', null)
        .eq('open_leads.status', 'open')
        .eq('open_tasks.done', false)
        .eq('open_tasks.is_client_commitment', false)
        .eq('outbound.direction', 'outbound')
        .order('verified', { referencedTable: 'people', ascending: false })
        .order('full_name', { referencedTable: 'people' })
        .or(VISIBLE);
      if (search !== '') query = query.or(`name.ilike.${containsPattern(search)},notes.ilike.${containsPattern(search)}`);
      if (industry !== '') query = query.eq('industry', industry);
      if (clientsOnly) query = query.eq('is_client', true);
      const rows = unwrap(await query.order('name').limit(COMPANY_LIST_LIMIT));
      return rows.map((row) => {
        const lead = currentLead(row.board_leads);
        const touch = lastTouch(row.outbound);
        return {
          id: row.id,
          name: row.name,
          industry: row.industry,
          country: row.country,
          website: row.website,
          employees_min: row.employees_min,
          employees_max: row.employees_max,
          revenue_usd_min: row.revenue_usd_min,
          revenue_usd_max: row.revenue_usd_max,
          is_client: row.is_client,
          origin: row.origin,
          updated_at: row.updated_at,
          description: row.description,
          notes: row.notes,
          reapproach: REAPPROACH.find((value) => value === row.reapproach) ?? null,
          original_disqualification: row.original_disqualification,
          search_template_codes: row.search_template_codes,
          outreach_owner_id: row.outreach_owner_id,
          verified_contacts: row.verified_contacts[0]?.count ?? 0,
          in_flow: row.accepted_leads.length > 0,
          main_contact: row.people[0] ?? null,
          contacts: row.people,
          open_leads: row.open_leads.length,
          open_lead_value: row.open_leads.reduce((sum, item) => sum + item.expected_value_usd, 0),
          last_activity_at: row.open_leads.reduce(
            (latest, item) => (item.last_activity_at !== null && item.last_activity_at > latest ? item.last_activity_at : latest), row.updated_at),
          markets: readMarkets(row.markets),
          current_lead: lead,
          board_status: boardStatus(lead),
          owner_id: lead?.owner_id ?? row.outreach_owner_id,
          next_step: pickNextStep(row.open_tasks),
          touches: touch.count,
          last_touch_at: touch.at,
        };
      });
    },
  });
}

/** A company to choose in a form: for a new meeting or a new task. */
export type CompanyChoice = Pick<Company, 'id' | 'name'>;
export const COMPANY_CHOICES = 20;

/** Companies whose name contains the text, at most 20, by name. */
export async function searchCompanies(text: string): Promise<CompanyChoice[]> {
  const term = text.trim();
  if (term === '') return [];
  return unwrap(await supabase.from('companies').select('id, name').ilike('name', `%${literal(term)}%`).order('name').limit(COMPANY_CHOICES));
}

/** The codes of the search templates, for the mandate picker; by code. */
export function mandateOptionsQuery() {
  return queryOptions({
    queryKey: ['search_templates', 'codes'],
    queryFn: async (): Promise<MandateOption[]> => unwrap(await supabase.from('search_templates').select('code, name').order('code')),
  });
}

/** The industries of the listed companies (rule R-CO-05 applies), each once, sorted. */
export function companyIndustriesQuery() {
  return queryOptions({
    queryKey: ['companies', 'industries'],
    queryFn: async (): Promise<string[]> => {
      const rows = unwrap(await supabase.from('companies').select(`industry, ${ACCEPTED_LEADS}`)
        .in('accepted_leads.status', ACCEPTED).or(VISIBLE).order('industry'));
      return [...new Set(rows.map((row) => row.industry))];
    },
  });
}

const DETAIL_COLUMNS = `*, contacts(*),
  leads(id, status, stage, origin, business_need, target_country, deal_model, expected_value_usd, via_agent, created_at),
  excluded:exclusions(id, reason)`;

/** A company with its people (suggested ones included), leads and exclusion; null when there is no such company. */
export function companyDetailQuery(id: number) {
  return queryOptions({
    queryKey: ['companies', 'detail', id],
    queryFn: async (): Promise<CompanyDetail | null> => {
      const answer = await supabase.from('companies').select(DETAIL_COLUMNS)
        .eq('id', id)
        .eq('excluded.kind', 'company')
        .order('verified', { referencedTable: 'contacts', ascending: false })
        .order('full_name', { referencedTable: 'contacts' })
        .order('created_at', { referencedTable: 'leads', ascending: false })
        .maybeSingle();
      const row = unwrap(answer);
      return row === null ? null : { ...row, markets: readMarkets(row.markets) };
    },
  });
}

/**
 * Companies that may be the one being added: the same name (whatever the letter case) or a website on the same
 * domain. At most 5. Asks nothing while both are empty.
 */
export function companyDuplicatesQuery({ name, website }: { name: string; website?: string | null }) {
  const wantedName = name.trim();
  const domain = normalizeDomain(website);
  return queryOptions({
    queryKey: ['companies', 'duplicates', { name: wantedName.toLowerCase(), domain }],
    queryFn: async (): Promise<CompanyDuplicate[]> => {
      const tests: string[] = [];
      // Without wildcards `ilike` is "equal, whatever the letter case". Characters with a meaning in the filter become "any one character".
      if (wantedName !== '') tests.push(`name.ilike."${wantedName.replace(/["\\%*]/g, '_')}"`);
      if (domain !== null) tests.push(`website.ilike.${containsPattern(domain)}`);
      if (tests.length === 0) return [];
      return unwrap(await supabase.from('companies').select('id, name, website').or(tests.join(',')).order('name').limit(5));
    },
  });
}

/** Adds a company by hand and returns it. */
export async function createCompany(input: CompanyInput): Promise<Company> {
  const answer = await supabase.from('companies').insert(input).select().single();
  return unwrap(answer);
}

export async function updateCompany(id: number, changes: Partial<CompanyInput> & CompanyBoardChanges): Promise<Company> {
  const answer = await supabase.from('companies').update(changes).eq('id', id).select().single();
  return unwrap(answer);
}

/** Deletes the company and, by the database's cascade, everything that hangs on it. */
export async function deleteCompany(id: number): Promise<void> {
  const { error } = await supabase.from('companies').delete().eq('id', id);
  throwIfError(error);
}

/**
 * Sets what is known about the company in one Asian market. The markets are one jsonb value on the company: the entry
 * of this market is replaced (its source is kept). The others are read again first, so that a screen that was opened
 * before someone else's change does not write the old values back.
 */
export async function saveCompanyMarket(companyId: number, input: CompanyMarketInput): Promise<Company> {
  const answer = await supabase.from('companies').select('markets').eq('id', companyId).single();
  throwIfError(answer.error);
  const stored = answer.data?.markets;
  const note = input.note?.trim() ?? '';
  const entry: MarketEntry = {
    status: input.status, fit: input.fit, note: note === '' ? null : note, source_url: readMarkets(stored ?? null)[input.market]?.source_url ?? null,
    checked_at: new Date().toISOString(),
  };
  const markets = { ...(isObject(stored) ? stored : {}), [input.market]: { ...entry } };
  const saved = await supabase.from('companies').update({ markets }).eq('id', companyId).select().single();
  return unwrap(saved);
}

// ---------------------------------------------------------------- the board's writes

/**
 * Sets the board status of a company through the database gate, which moves the current lead (or creates a manual
 * lead when the company has none) and writes the timeline entry itself. Returns the lead.
 */
export async function setTrackerStatus(companyId: number, status: TrackerStatus, note?: string): Promise<Lead> {
  const text = note?.trim() ?? '';
  return unwrap(await supabase.rpc('set_tracker_status', { p_company_id: companyId, p_status: status, ...(text === '' ? {} : { p_note: text }) }));
}

/**
 * Makes a person responsible for the company. With a current lead its owner is set through `assign_lead` (which needs
 * a listed person, so the lead keeps its owner when `ownerId` is null); the company's own outreach owner is set either way.
 */
export async function setCompanyOwner(row: Pick<CompanyListRow, 'id' | 'current_lead'>, ownerId: string | null): Promise<Company> {
  if (row.current_lead !== null && ownerId !== null) await assignLead(row.current_lead.id, ownerId);
  return updateCompany(row.id, { outreach_owner_id: ownerId });
}

/**
 * Writes the company's next step: updates the text of its next-step task, or creates the task (for the shown owner,
 * else for `me`, on the current lead) when it has none. Empty text changes nothing: a task is never deleted from here.
 * Returns the task, or null when nothing was written.
 */
export async function saveNextStep(row: Pick<CompanyListRow, 'id' | 'next_step' | 'owner_id' | 'current_lead'>, text: string, me: string): Promise<Task | null> {
  const description = text.trim();
  if (description === '') return null;
  if (row.next_step !== null) {
    return unwrap(await supabase.from('tasks').update({ description }).eq('id', row.next_step.id).select().single());
  }
  return createTask({ company_id: row.id, lead_id: row.current_lead?.id ?? null, description, assignee_id: row.owner_id ?? me });
}

/** Sets (or, with null, clears) the due date of the company's next step. Nothing to do without one. */
export async function setNextStepDate(row: Pick<CompanyListRow, 'next_step'>, dueDate: string | null): Promise<Task | null> {
  return row.next_step === null ? null : setTaskDueDate(row.next_step.id, dueDate);
}

/** Marks the company's next step done (through `complete_tasks`); the next open task becomes the next step. */
export async function completeNextStep(row: Pick<CompanyListRow, 'next_step'>): Promise<number> {
  return row.next_step === null ? 0 : markTasksDone([row.next_step.id]);
}
