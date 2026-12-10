// Every read and write of companies.

import { queryOptions } from '@tanstack/react-query';
import { MARKETS, MARKET_FITS, MARKET_STATUSES, normalizeDomain } from '@ymt/domain';
import { supabase } from '@/shared/supabase/client.ts';
import { throwIfError, unwrap } from '@/shared/supabase/index.ts';
import type { Json } from '@/shared/supabase/index.ts';
import type {
  Company, CompanyDetail, CompanyDuplicate, CompanyFilters, CompanyInput, CompanyListRow, CompanyMarketInput, CompanyMarkets, MarketEntry,
} from './types.ts';

export const COMPANY_LIST_LIMIT = 500;

const LIST_COLUMNS = `id, name, industry, country, website, employees_min, employees_max, revenue_usd_min, revenue_usd_max, is_client, origin,
  updated_at, markets`;
// Rule R-CO-05: a company found by research is listed only once one of its leads is accepted. The accepted leads are
// embedded (see the filter on `accepted_leads.status`), and a research company without one is filtered out by the
// database. Companies added by hand always show.
const ACCEPTED_LEADS = 'accepted_leads:leads(id)';
const ACCEPTED = ['open', 'won', 'lost'];
const VISIBLE = 'origin.eq.manual,accepted_leads.not.is.null';
// What the list shows beside the company itself: its confirmed people (role-checked first) and its open leads.
const LIST_EXTRAS = 'people:contacts(id, full_name), open_leads:leads(expected_value_usd, last_activity_at)';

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

/**
 * A `*text*` pattern for an `ilike` inside `.or()`. The characters that have a meaning there (quote, backslash and the
 * wildcards % and *) are replaced by `_`, which matches any one character, so what a person types cannot break the filter.
 */
export function containsPattern(text: string): string {
  return `"*${text.trim().replace(/["\\%*]/g, '_')}*"`;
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
        .eq('open_leads.status', 'open')
        .order('verified', { referencedTable: 'people', ascending: false })
        .order('full_name', { referencedTable: 'people' })
        .or(VISIBLE);
      if (search !== '') query = query.or(`name.ilike.${containsPattern(search)},notes.ilike.${containsPattern(search)}`);
      if (industry !== '') query = query.eq('industry', industry);
      if (clientsOnly) query = query.eq('is_client', true);
      const rows = unwrap(await query.order('name').limit(COMPANY_LIST_LIMIT));
      return rows.map((row) => ({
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
        verified_contacts: row.verified_contacts[0]?.count ?? 0,
        in_flow: row.accepted_leads.length > 0,
        main_contact: row.people[0] ?? null,
        open_leads: row.open_leads.length,
        open_lead_value: row.open_leads.reduce((sum, lead) => sum + lead.expected_value_usd, 0),
        last_activity_at: row.open_leads.reduce(
          (latest, lead) => (lead.last_activity_at !== null && lead.last_activity_at > latest ? lead.last_activity_at : latest), row.updated_at),
        markets: readMarkets(row.markets),
      }));
    },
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

export async function updateCompany(id: number, changes: Partial<CompanyInput>): Promise<Company> {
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
 * of this market is replaced (its source is kept), the others stay as `current` has them.
 */
export async function saveCompanyMarket(companyId: number, current: CompanyMarkets, input: CompanyMarketInput): Promise<Company> {
  const note = input.note?.trim() ?? '';
  const entry: MarketEntry = {
    status: input.status, fit: input.fit, note: note === '' ? null : note, source_url: current[input.market]?.source_url ?? null,
    checked_at: new Date().toISOString(),
  };
  const markets: CompanyMarkets = { ...current, [input.market]: entry };
  const answer = await supabase.from('companies').update({ markets }).eq('id', companyId).select().single();
  return unwrap(answer);
}
