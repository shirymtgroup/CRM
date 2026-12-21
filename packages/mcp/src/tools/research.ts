// Research tools: search templates, a search session from start to finish, the check before a submit, and the submit
// gate. The gates are the database functions of migration 10 (start_search_session, submit_lead,
// record_skipped_company, finish_search_session, next_watch_list_entries, mark_watch_list_checked); they check
// membership, session ownership, duplicates, exclusions and SHEPHA's list again whatever this server sends.

import {
  BUSINESS_MODELS, CUSTOMER_TYPES, EXPORT_PROOFS, ISRAEL_CONNECTIONS, MARKET_FITS, MARKET_STATUSES, MARKETS, MAX_SESSION_BATCH,
  MIN_SESSION_BATCH, NEED_TYPES, RELATIONSHIP_ROLES, SEARCH_TEMPLATE_STATUSES, SECTORS, SKIP_REASONS, SUBSECTOR_FITS, TRIGGER_KINDS,
  VERDICTS, type SearchCriteria,
} from '../domain.ts';
import { rows, type Db } from '../db.ts';
import { EVIDENCE_RULES } from '../instructions.ts';
import { InputError, day, id, integer, listOf, object, oneOf, text, url, type JsonSchema } from '../schema.ts';
import { defineTool } from '../tool.ts';

// ---------------------------------------------------------------- templates

export interface TemplateRow {
  id: number;
  code: string;
  name: string;
  status: string;
  owner_id: string | null;
  default_batch: number;
  freshness_days: number;
  default_deal_model: string | null;
  current_version_id: number | null;
}

export interface VersionRow extends Record<keyof SearchCriteria, unknown> {
  id: number;
  version: number;
}

const TEMPLATE_COLUMNS = 'id, code, name, status, owner_id, default_batch, freshness_days, default_deal_model, current_version_id';
const VERSION_COLUMNS = 'id, version, target_countries, need_types, extra_needs, accept_rule, false_positives, employees_min, employees_max, '
  + 'revenue_min_usd, revenue_max_usd, revenue_floor_usd, sectors, extra_sectors, search_terms, exclusions, proposed_service, service_codes, instructions';

const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
const numberOrNull = (value: unknown): number | null => (typeof value === 'number' ? value : null);

/** The stored lists of a version row as criteria. */
export function criteriaOf(row: VersionRow): SearchCriteria {
  return {
    target_countries: texts(row.target_countries), need_types: texts(row.need_types), extra_needs: texts(row.extra_needs),
    accept_rule: String(row.accept_rule ?? ''), false_positives: texts(row.false_positives),
    employees_min: numberOrNull(row.employees_min), employees_max: numberOrNull(row.employees_max),
    revenue_min_usd: numberOrNull(row.revenue_min_usd), revenue_max_usd: numberOrNull(row.revenue_max_usd),
    revenue_floor_usd: numberOrNull(row.revenue_floor_usd), sectors: texts(row.sectors), extra_sectors: texts(row.extra_sectors),
    search_terms: texts(row.search_terms), exclusions: texts(row.exclusions), proposed_service: String(row.proposed_service ?? ''),
    service_codes: texts(row.service_codes), instructions: String(row.instructions ?? ''),
  };
}

/** A template by id or by code. */
export async function findTemplate(db: Db, by: { template_id?: number; code?: string }): Promise<TemplateRow> {
  if (by.template_id === undefined && by.code === undefined) throw new InputError('Give template_id or code.');
  const query = db.from('search_templates').select(TEMPLATE_COLUMNS);
  const found = await rows<TemplateRow | null>(
    (by.template_id !== undefined ? query.eq('id', by.template_id) : query.eq('code', (by.code ?? '').toUpperCase())).maybeSingle());
  if (!found) throw new InputError(`Search template ${by.template_id ?? by.code} was not found.`);
  return found;
}

export async function currentVersion(db: Db, template: TemplateRow): Promise<VersionRow | null> {
  if (template.current_version_id === null) return null;
  return rows<VersionRow | null>(db.from('search_template_versions').select(VERSION_COLUMNS).eq('id', template.current_version_id).maybeSingle());
}

/** Offering code → English name, for the given codes. */
export async function offeringNames(db: Db, codes: readonly string[]): Promise<Map<string, string>> {
  if (codes.length === 0) return new Map();
  const found = await rows<{ code: string; name_en: string; status: string }[]>(db.from('offerings').select('code, name_en, status').in('code', codes));
  return new Map(found.map((row) => [row.code, row.name_en]));
}

const TEMPLATE_BY = {
  template_id: id('The id of the search template.'),
  code: text('The code of the search template, e.g. JP1 (instead of template_id).', { maxLength: 12 }),
};

export const listSearchTemplates = defineTool<{ status: string }>({
  name: 'list_search_templates',
  title: 'List search templates',
  description: 'The search templates the team defined in the CRM: code, name, status, owner and session size. Active ones can be run.',
  readOnly: true,
  inputSchema: object({ status: oneOf([...SEARCH_TEMPLATE_STATUSES, 'all'], 'Which templates (default active).') }),
  async run({ status = 'active' }, { db }) {
    let query = db.from('search_templates').select(`${TEMPLATE_COLUMNS}, owner:profiles(display_name)`);
    if (status !== 'all') query = query.eq('status', status);
    const found = await rows<(TemplateRow & { owner: { display_name: string } | null })[]>(query.order('code'));
    return found.map((t) => ({
      id: t.id, code: t.code, name: t.name, status: t.status, owner: t.owner?.display_name ?? null, default_batch: t.default_batch,
      freshness_days: t.freshness_days, has_criteria: t.current_version_id !== null,
    }));
  },
});

export const getSearchTemplate = defineTool<{ template_id?: number; code?: string }>({
  name: 'get_search_template',
  title: 'Get a search template',
  description: 'One search template with the criteria of its current version: target countries, needs, accept rule, false positives, size, '
    + 'sectors, search terms, what to leave out, instructions and the offerings YMT proposes.',
  readOnly: true,
  inputSchema: object(TEMPLATE_BY),
  async run(args, { db }) {
    const template = await findTemplate(db, args);
    const version = await currentVersion(db, template);
    const criteria = version ? criteriaOf(version) : null;
    const offerings = criteria ? await offeringNames(db, criteria.service_codes) : new Map<string, string>();
    return {
      template: { id: template.id, code: template.code, name: template.name, status: template.status, default_batch: template.default_batch,
        freshness_days: template.freshness_days, default_deal_model: template.default_deal_model },
      version: version?.version ?? null,
      criteria,
      offerings: [...offerings].map(([code, name]) => ({ code, name })),
    };
  },
});

// ---------------------------------------------------------------- sessions

interface SessionRow {
  id: number;
  status: string;
  batch_size: number;
  watch_list_id: number | null;
  lead_id: number | null;
  companies_checked: number;
  candidates_found: number;
  cards_created: number;
  duplicates: number;
  filtered: number;
  summary: string | null;
  error: string | null;
}

const sessionSummary = (s: SessionRow) => ({
  session_id: s.id, status: s.status, batch_size: s.batch_size, watch_list_id: s.watch_list_id, lead_id: s.lead_id,
  companies_checked: s.companies_checked, candidates_found: s.candidates_found, leads_created: s.cards_created, duplicates: s.duplicates,
  filtered: s.filtered, ...(s.summary ? { summary: s.summary } : {}), ...(s.error ? { error: s.error } : {}),
});

/** How many of the CRM's company names start_search_session passes on (the database returns up to 3,000). */
export const SKIP_LIST_SHOWN = 300;

export const startSearchSession = defineTool<{ template_id?: number; code?: string; batch_size?: number; watch_list_id?: number; lead_id?: number }>({
  name: 'start_search_session',
  title: 'Start a search session',
  description: `Opens a search session for one template (${MIN_SESSION_BATCH} to ${MAX_SESSION_BATCH} companies; default the template's size). `
    + 'Returns the session id, the criteria, the evidence rules, the oldest allowed publication date and the companies to skip. '
    + 'With watch_list_id the session works through that list (use next_watch_list_entries); with lead_id it researches one lead again (size 1).',
  readOnly: false,
  inputSchema: object({
    ...TEMPLATE_BY,
    batch_size: integer(`How many leads this session looks for (${MIN_SESSION_BATCH} to ${MAX_SESSION_BATCH}).`, { minimum: MIN_SESSION_BATCH, maximum: MAX_SESSION_BATCH }),
    watch_list_id: id('Work through this watch list instead of the open web.'),
    lead_id: id('Research this one lead again, with its own template.'),
  }),
  async run(args, { db }) {
    let templateId: number | null = null;
    let batch: number | null = args.batch_size ?? null;
    if (args.template_id !== undefined || args.code !== undefined) {
      const template = await findTemplate(db, args);
      templateId = template.id;
      batch ??= args.lead_id === undefined ? template.default_batch : 1;
    } else if (args.lead_id === undefined) {
      throw new InputError('Give template_id or code (or lead_id to research one lead again).');
    }
    const started = await rows<{
      session: SessionRow; template: { id: number; code: string; name: string; freshness_days: number };
      version: VersionRow; published_after: string; skip: { companies: string[]; excluded: string[] };
    }>(db.rpc('start_search_session', {
      p_template_id: templateId, p_batch_size: batch ?? 1, p_watch_list_id: args.watch_list_id ?? null, p_lead_id: args.lead_id ?? null,
    }));
    const companies = started.skip.companies;
    return {
      ...sessionSummary(started.session),
      template: { id: started.template.id, code: started.template.code, name: started.template.name, version: started.version.version },
      published_after: started.published_after,
      criteria: criteriaOf(started.version),
      evidence_rules: EVIDENCE_RULES,
      skip: {
        excluded_companies: started.skip.excluded,
        companies_in_crm: { total: companies.length, newest: companies.slice(0, SKIP_LIST_SHOWN) },
        note: 'Use check_company for every candidate: it also checks SHEPHA\'s list and earlier leads, which this list does not show.',
      },
      next: started.session.watch_list_id !== null
        ? 'Call next_watch_list_entries for the companies to check, then mark_watch_list_checked for the ones you checked.'
        : 'Search, check_company each candidate, submit_lead or record_skipped_company, then finish_search_session.',
    };
  },
});

export const finishSearchSession = defineTool<{ session_id: number; status: string; summary?: string; error?: string }>({
  name: 'finish_search_session',
  title: 'Finish a search session',
  description: 'Closes your open search session: finished with a short summary, or failed with the error.',
  readOnly: false,
  inputSchema: object({
    session_id: id('The session from start_search_session.'),
    status: oneOf(['finished', 'failed'], 'finished, or failed when the search could not be done.'),
    summary: text('What was searched and found, in a few sentences (at most 5,000 characters).', { maxLength: 5000 }),
    error: text('Why the session failed (required with status failed; at most 2,000 characters).', { maxLength: 2000 }),
  }, ['session_id', 'status']),
  async run(args, { db }) {
    if (args.status === 'failed' && !args.error) throw new InputError('A failed session needs the error.');
    const session = await rows<SessionRow>(db.rpc('finish_search_session', {
      p_session_id: args.session_id, p_status: args.status, p_summary: args.summary ?? null, p_error: args.error ?? null,
    }));
    return sessionSummary(session);
  },
});

export const recordSkippedCompany = defineTool<{ session_id: number; company_name: string; reason: string; website?: string; detail?: string; source_url?: string }>({
  name: 'record_skipped_company',
  title: 'Record a skipped company',
  description: 'A company you looked at in this session and left out, with the reason. It is kept on the session for the research report.',
  readOnly: false,
  inputSchema: object({
    session_id: id('The session from start_search_session.'),
    company_name: text('The company\'s name.', { maxLength: 200 }),
    reason: oneOf(SKIP_REASONS, 'Why it was left out.'),
    website: text('Its website.', { maxLength: 300 }),
    detail: text('A short explanation (at most 1,000 characters).', { maxLength: 1000 }),
    source_url: url('The page that shows the reason.'),
  }, ['session_id', 'company_name', 'reason']),
  async run(args, { db }) {
    return rows(db.rpc('record_skipped_company', {
      p_session_id: args.session_id, p_company_name: args.company_name, p_reason: args.reason, p_website: args.website ?? null,
      p_detail: args.detail ?? null, p_source_url: args.source_url ?? null,
    }));
  },
});

export const nextWatchListEntries = defineTool<{ session_id: number; limit?: number }>({
  name: 'next_watch_list_entries',
  title: 'Next companies of the watch list',
  description: 'For a session started with a watch list: the listed companies to check next (longest unchecked first; excluded ones left out).',
  readOnly: true,
  inputSchema: object({
    session_id: id('The session from start_search_session.'),
    limit: integer('How many (1 to 25; default twice the session size).', { minimum: 1, maximum: 25 }),
  }, ['session_id']),
  async run(args, { db }) {
    return rows(db.rpc('next_watch_list_entries', { p_session_id: args.session_id, p_limit: args.limit ?? null }));
  },
});

export const markWatchListChecked = defineTool<{ session_id: number; entry_ids: number[] }>({
  name: 'mark_watch_list_checked',
  title: 'Mark watch-list companies checked',
  description: 'The watch-list companies this session checked, found or not, so the next session starts with others.',
  readOnly: false,
  inputSchema: object({
    session_id: id('The session from start_search_session.'),
    entry_ids: listOf(id('An entry_id from next_watch_list_entries.'), 'The entries checked.', { minItems: 1, maxItems: 100 }),
  }, ['session_id', 'entry_ids']),
  async run(args, { db }) {
    const newly = await rows<number>(db.rpc('mark_watch_list_checked', { p_session_id: args.session_id, p_entry_ids: args.entry_ids }));
    return { newly_marked: newly };
  },
});

// ---------------------------------------------------------------- the check before a submit

const IN_PLAY = ['needs_review', 'manual_assignment', 'verify', 'open'];

/** The answer of public.check_company (migration 13). */
export interface CompanyCheck {
  in_crm: null | {
    company_id: number; name: string; website: string | null; country: string | null; is_client: boolean; matched_by: 'domain' | 'registry' | 'name';
    leads: { id: number; status: string; stage: string | null; need_type: string; target_country: string; created_at: string }[];
    last_activity: { at: string; channel: string; summary: string } | null;
  };
  excluded: boolean;
  exclusion_category: string | null;
  on_shepha_list: boolean;
  recently_checked: { session_id: number | null; template_code: string; at: string; reason: string }[];
}

/** What to do next, from the check. */
export function checkAdvice(check: CompanyCheck): string {
  if (check.on_shepha_list) return 'Do not submit: it is on SHEPHA\'s list. Record it with record_skipped_company, reason shepha_exclusion.';
  if (check.excluded) return 'Do not submit: it is on YMT\'s excluded companies. Record it with record_skipped_company, reason excluded.';
  if (check.in_crm?.leads.some((lead) => IN_PLAY.includes(lead.status))) {
    return 'It already has an initiative in play. Submit only a different one (another need type or target country) with a new source; the same one is refused as a duplicate.';
  }
  if (check.in_crm?.matched_by === 'name') {
    return 'A company with the same name is in the CRM: submit only if it is the same company (the lead will be flagged as a possible duplicate).';
  }
  if (check.recently_checked.length > 0) return 'It was checked recently: submit only with new evidence published since then.';
  return 'Not known to block: it may be submitted if it fits the template.';
}

export const checkCompany = defineTool<{ name: string; website?: string; registry_number?: string; hq_country?: string }>({
  name: 'check_company',
  title: 'Check a company',
  description: 'Before submitting a candidate: is it already in the CRM (with its leads, stage and last activity), is it on YMT\'s '
    + 'excluded companies, is it on SHEPHA\'s list (yes or no only), and was it checked or skipped by a recent session? Reads only.',
  readOnly: true,
  inputSchema: object({
    name: text('The company\'s name as found.', { maxLength: 300 }),
    website: text('Its website or domain.', { maxLength: 2000 }),
    registry_number: text('Israeli company number or other registry id.', { maxLength: 40 }),
    hq_country: text('Its HQ country (default Israel): a name match counts only in the same country.', { maxLength: 80 }),
  }, ['name']),
  async run(args, { db }) {
    const check = await rows<CompanyCheck>(db.rpc('check_company', {
      p_name: args.name, p_website: args.website ?? null, p_registry: args.registry_number ?? null, p_country: args.hq_country ?? null,
    }));
    return { ...check, advice: checkAdvice(check) };
  },
});

// ---------------------------------------------------------------- the submit gate

/** Company fields a fact can cite (private.parse_finding: classified_fields). */
export const FACT_FIELDS = ['entity_name', 'parent_company', 'business_unit', 'israel_connection', 'incorporation_country', 'hq_country',
  'model_primary', 'model_secondary', 'sector', 'subsector', 'customer_types', 'customer_markets', 'employees', 'revenue', 'ownership',
  'export_proof', 'registry_number', 'other_names'] as const;

const cited = (what: string) => `${what} Counts only with a fact citing this field.`;

const COMPANY_SCHEMA = object({
  entity_name: text(cited('The legal or trading name of the entity the evidence is about.'), { maxLength: 200 }),
  website: text('The company\'s website.', { maxLength: 300 }),
  parent_company: text(cited('Parent company.'), { maxLength: 200 }),
  business_unit: text(cited('Business unit.'), { maxLength: 200 }),
  israel_connection: oneOf(ISRAEL_CONNECTIONS, cited('Connection to Israel (none is skipped; unknown goes to manual assignment).')),
  incorporation_country: text(cited('Country of incorporation.'), { maxLength: 100 }),
  hq_country: text(cited('HQ country.'), { maxLength: 100 }),
  model_primary: oneOf(BUSINESS_MODELS, cited('Main business model.')),
  model_secondary: oneOf([...BUSINESS_MODELS, 'none'], cited('Second business model.')),
  sector: oneOf(SECTORS, cited('Sector.')),
  subsector: text(cited('Subsector.'), { maxLength: 200 }),
  customer_types: listOf(oneOf(CUSTOMER_TYPES, 'A customer type.'), cited('Customer types.'), { maxItems: 3 }),
  customer_markets: listOf(text('A market.', { maxLength: 100 }), cited('Where its customers are.'), { maxItems: 50 }),
  employees_min: integer('Employees, lowest figure (one figure: min = max). Counts only with a fact for "employees".', { minimum: 0 }),
  employees_max: integer('Employees, highest figure.', { minimum: 0 }),
  employees_as_of: text('When the employee figure was true.', { maxLength: 40 }),
  revenue_usd_min: integer('Annual revenue in USD, lowest figure. Counts only with a fact for "revenue".', { minimum: 0 }),
  revenue_usd_max: integer('Annual revenue in USD, highest figure.', { minimum: 0 }),
  revenue_fiscal_year: integer('Fiscal year of the revenue.', { minimum: 1900, maximum: 2100 }),
  revenue_basis: oneOf(['reported', 'estimated', 'unknown'], 'Whether the revenue is reported or estimated.'),
  revenue_original: text('The revenue as the source states it, with its currency.', { maxLength: 100 }),
  ownership: text(cited('Ownership (private, listed, family …).'), { maxLength: 200 }),
  export_proof: oneOf(EXPORT_PROOFS, cited('Proof that it exports (none is skipped).')),
  registry_number: text(cited('Israeli company number or other registry id.'), { maxLength: 40 }),
  description: text('What the company does, in your own words (cut at 600 characters).', { maxLength: 20000 }),
  other_names: listOf(text('Another name.', { maxLength: 200 }), cited('Hebrew, former or group names.'), { maxItems: 50 }),
}, [], 'The classification of the company. Each value counts only when a fact in facts cites its field.');

export const LEAD_SCHEMA: JsonSchema = object({
  company_name: text('The company\'s name.', { maxLength: 200 }),
  website: text('Its website.', { maxLength: 300 }),
  source_url: url('The page that states the business need.'),
  source_title: text('The page\'s title.', { maxLength: 300 }),
  source_kind: oneOf(['web', 'job'], 'web, or job for a job posting.'),
  published_on: day('When the source was published (YYYY-MM-DD, not in the future, not older than published_after).'),
  quote: text('A sentence copied word for word from the source that shows the need (at most 1,000 characters).', { maxLength: 1000 }),
  target_country: text('The market the need is about, e.g. Japan.', { maxLength: 100 }),
  need_type: oneOf(NEED_TYPES, 'The kind of need.'),
  relationship_role: oneOf(RELATIONSHIP_ROLES, 'What the company would be to YMT.'),
  business_need: text('The initiative in one or two sentences (also the lead\'s title; cut at 500 characters).', { maxLength: 20000 }),
  verdict: oneOf(VERDICTS, 'Your recommendation (not a decision): match, weak, defer or no_match (no_match is skipped).'),
  verdict_reason: text('Why, in a few sentences (cut at 600 characters).', { maxLength: 20000 }),
  reason_to_act: text('Why now (cut at 600 characters).', { maxLength: 20000 }),
  trigger_kind: oneOf(TRIGGER_KINDS, 'The dated event behind the lead.'),
  trigger_strength: text('How strong the trigger is (cut at 400 characters).', { maxLength: 20000 }),
  subsector_fit: oneOf(SUBSECTOR_FITS, 'How the subsector fits YMT.'),
  service_code: text('The offering YMT would propose (a code of the catalogue, see get_search_template), or none.', { maxLength: 20 }),
  proposed_service: text('The service YMT would propose, in words (cut at 300 characters).', { maxLength: 20000 }),
  company: COMPANY_SCHEMA,
  facts: listOf(object({
    field: oneOf(FACT_FIELDS, 'The company field this fact supports (employees and revenue for the size figures).'),
    value: text('The value as found.', { maxLength: 500 }),
    source_url: url('The page that states it.'),
    quote: text('The sentence that states it.', { maxLength: 1000 }),
    entity_covered: text('Which entity the page is about, when not the company itself (e.g. the group).', { maxLength: 200 }),
  }, ['field', 'value', 'source_url']), 'One fact per value, with its source.', { maxItems: 100 }),
  markets: listOf(object({
    market: oneOf(MARKETS, 'The target market.'),
    status: oneOf(MARKET_STATUSES, 'Where the company stands there (counts only with source_url; established or main_market is skipped as already established).'),
    fit: oneOf(MARKET_FITS, 'How well it fits there.'),
    note: text('A short note.', { maxLength: 300 }),
    source_url: url('The page that shows the status.'),
  }, ['market', 'fit']), 'The company\'s standing in YMT\'s target markets.', { maxItems: 4 }),
  unknowns: listOf(text('A fact no source states.', { maxLength: 200 }), 'Facts you could not find.', { maxItems: 50 }),
  contacts: listOf(object({
    full_name: text('The person\'s name.', { maxLength: 120 }),
    job_title: text('Their job title.', { maxLength: 150 }),
    source_url: url('The page that names them.'),
    quote: text('The sentence that names them (and shows the e-mail, if given).', { maxLength: 600 }),
    email: text('A business e-mail shown in the quote.', { maxLength: 200 }),
    linkedin_url: text('A personal LinkedIn profile (linkedin.com/in/…).', { maxLength: 300 }),
  }, ['full_name', 'job_title', 'source_url', 'quote']), 'Up to 3 decision makers; they become suggested contacts.', { maxItems: 3 }),
  routes: object({
    email: text('General business e-mail.', { maxLength: 200 }),
    phone: text('Switchboard.', { maxLength: 40 }),
    quote: text('The sentence that shows them.', { maxLength: 600 }),
    source_url: url('The page that shows them.'),
    linkedin_page_url: text('The company\'s LinkedIn page.', { maxLength: 300 }),
    contact_page_url: text('The company\'s contact page.', { maxLength: 500 }),
  }, [], 'General routes to the company, each found on a cited page.'),
}, ['company_name', 'source_url', 'source_kind', 'published_on', 'quote', 'target_country', 'need_type', 'relationship_role', 'business_need',
  'verdict', 'verdict_reason', 'trigger_kind', 'subsector_fit'], 'One finding.');

export const submitLead = defineTool<{ session_id: number; lead: Record<string, unknown> & { published_on: string } }>({
  name: 'submit_lead',
  title: 'Submit a lead',
  description: 'One finding of your search session, with evidence for every value. The database checks duplicates, exclusions and SHEPHA\'s '
    + 'list again and stores it as a lead waiting for review (needs_review), never decided. Answers created, duplicate or skipped with the reason.',
  readOnly: false,
  inputSchema: object({ session_id: id('The session from start_search_session.'), lead: LEAD_SCHEMA }, ['session_id', 'lead']),
  async run({ session_id, lead }, { db, now }) {
    if (lead.published_on > now().toISOString().slice(0, 10)) throw new InputError('lead.published_on is in the future');
    return rows(db.rpc('submit_lead', { p_session_id: session_id, p_lead: lead }));
  },
});

export const RESEARCH_TOOLS = [listSearchTemplates, getSearchTemplate, startSearchSession, checkCompany, submitLead, recordSkippedCompany,
  finishSearchSession, nextWatchListEntries, markWatchListChecked];

