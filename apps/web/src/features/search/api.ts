// The records the quick search finds (rule R-CO-09): companies, people and open leads whose text holds what was typed.
// Two characters are the least it asks the database for, and each kind gives at most eight. A company found by research
// shows only once one of its leads was accepted (rule R-CO-05), and so do its people.

import { queryOptions } from '@tanstack/react-query';
import { ACCEPTED_STATUSES } from '@ymt/domain';
import { containsPattern, startsWithPattern } from '@/features/companies/index.ts';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrap } from '@/shared/supabase/index.ts';

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_LIMIT = 8;
/** People are filtered here by whether their company shows, so more are read than are kept. */
const PEOPLE_READ = SEARCH_LIMIT * 4;
const COMPANIES_READ = SEARCH_LIMIT * 2;

export type RecordKind = 'company' | 'person' | 'lead';

/** One record of the results, or one the person opened lately. */
export interface FoundRecord {
  kind: RecordKind;
  id: number;
  title: string;
  /** One quiet line after the title: the industry, the person's job, the lead's company. */
  detail: string | null;
  to: string;
}

const LEAD_COLUMNS = 'id, business_need, target_country, company:companies(name)';
type LeadRow = { id: number; business_need: string; target_country: string };

const joined = (...parts: (string | null | undefined)[]): string | null => parts.filter(Boolean).join(' · ') || null;

const leadRecord = (lead: LeadRow, companyName: string | null | undefined): FoundRecord => (
  { kind: 'lead', id: lead.id, title: lead.business_need, detail: joined(companyName, lead.target_country), to: `/leads/${lead.id}` });

/** Names that start with the text come before names that only hold it; otherwise the database's order stays. */
function bestFirst(records: FoundRecord[], text: string): FoundRecord[] {
  const wanted = text.toLocaleLowerCase();
  const rank = (record: FoundRecord) => {
    const title = record.title.toLocaleLowerCase();
    if (title.startsWith(wanted)) return 0;
    return title.split(/\s+/).some((word) => word.startsWith(wanted)) ? 1 : 2;
  };
  return [...records].sort((a, b) => rank(a) - rank(b));
}

// The open leads of a company that matches are results too: people look for a lead by its company's name.
const companiesFound = () => supabase.from('companies').select('id, name, industry, country, accepted_leads:leads(id, status, business_need, target_country)')
  .in('accepted_leads.status', [...ACCEPTED_STATUSES])
  .or('origin.eq.manual,accepted_leads.not.is.null')
  .order('name').limit(COMPANIES_READ);

const peopleFound = () => supabase.from('contacts').select('id, full_name, job_title, email, company:companies(id, name, origin, accepted_leads:leads(id))')
  .in('company.accepted_leads.status', [...ACCEPTED_STATUSES])
  .eq('status', 'confirmed')
  .order('full_name').limit(PEOPLE_READ);

/** The rows of both reads, each once. */
function together<Row extends { id: number }>(first: readonly Row[], second: readonly Row[]): Row[] {
  return [...new Map([...first, ...second].map((row) => [row.id, row])).values()];
}

/**
 * Names that begin with the text are read on their own: "com" is in every web address that ends in .com, and those
 * would otherwise fill the answer before "Comax" is reached.
 */
export async function searchRecords(input: string): Promise<FoundRecord[]> {
  const text = input.trim();
  if (text.length < SEARCH_MIN_LENGTH) return [];
  const pattern = containsPattern(text);
  const start = startsWithPattern(text);
  const [companiesFirst, companies, peopleFirst, people, leads] = await Promise.all([
    companiesFound().ilike('name', start),
    companiesFound().or(`name.ilike.${pattern},website.ilike.${pattern}`),
    peopleFound().ilike('full_name', start),
    peopleFound().or(`full_name.ilike.${pattern},email.ilike.${pattern}`),
    supabase.from('leads').select(LEAD_COLUMNS).eq('status', 'open').or(`business_need.ilike.${pattern}`)
      .order('last_activity_at', { ascending: false, nullsFirst: false }).limit(SEARCH_LIMIT),
  ]);

  const companyRows = together(unwrap(companiesFirst), unwrap(companies));
  const foundCompanies = companyRows.map((row): FoundRecord => (
    { kind: 'company', id: row.id, title: row.name, detail: joined(row.industry, row.country), to: `/companies/${row.id}` }));
  const foundPeople = together(unwrap(peopleFirst), unwrap(people)).flatMap((row): FoundRecord[] => {
    const company = row.company;
    if (company === null || (company.origin !== 'manual' && company.accepted_leads.length === 0)) return [];
    return [{ kind: 'person', id: row.id, title: row.full_name, detail: joined(row.job_title, company.name), to: `/companies/${company.id}` }];
  });
  const foundLeads = [
    ...companyRows.flatMap((row) => row.accepted_leads.filter((lead) => lead.status === 'open').map((lead) => leadRecord(lead, row.name))),
    ...unwrap(leads).map((row) => leadRecord(row, row.company?.name)),
  ];
  const uniqueLeads = [...new Map(foundLeads.map((lead) => [lead.id, lead])).values()];
  return [
    ...bestFirst(foundCompanies, text).slice(0, SEARCH_LIMIT),
    ...bestFirst(foundPeople, text).slice(0, SEARCH_LIMIT),
    ...uniqueLeads.slice(0, SEARCH_LIMIT),
  ];
}

export function recordSearchQuery(input: string) {
  const text = input.trim();
  return queryOptions({
    queryKey: ['companies', 'quick-search', text.toLocaleLowerCase()],
    queryFn: () => searchRecords(text),
    enabled: text.length >= SEARCH_MIN_LENGTH,
  });
}
