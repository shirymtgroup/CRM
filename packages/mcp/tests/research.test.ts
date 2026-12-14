import { describe, expect, it } from 'vitest';
import { SKIP_LIST_SHOWN } from '../src/tools/research.ts';
import { FakeDb, ok, refused } from './fakeDb.ts';
import { call } from './helpers.ts';

const TEMPLATE = { id: 4, code: 'JP1', name: 'Japan water', status: 'active', owner_id: 'user-1', default_batch: 12, freshness_days: 183,
  default_deal_model: null, current_version_id: 9 };
const VERSION = { id: 9, version: 2, target_countries: ['Japan'], need_types: ['market_entry_distribution'], extra_needs: [], accept_rule: 'Dated plan',
  false_positives: [], employees_min: 50, employees_max: null, revenue_min_usd: null, revenue_max_usd: null, revenue_floor_usd: null, sectors: ['agri_food'],
  extra_sectors: [], search_terms: ['desalination'], exclusions: [], proposed_service: 'Market entry', service_codes: ['IL-01'], instructions: '' };

const LEAD = {
  company_name: 'Aqua Ltd', website: 'aqua.co.il', source_url: 'https://news.example.com/aqua-japan', source_kind: 'web', published_on: '2026-11-20',
  quote: 'Aqua plans to open a Tokyo office in 2027.', target_country: 'Japan', need_type: 'market_entry_distribution', relationship_role: 'client',
  business_need: 'Opening a Tokyo office', verdict: 'match', verdict_reason: 'Dated plan with a hire', trigger_kind: 'market_office_or_hire',
  subsector_fit: 'priority', company: { israel_connection: 'hq_israel', employees_min: 120, employees_max: 120 },
  facts: [{ field: 'israel_connection', value: 'HQ in Haifa', source_url: 'https://aqua.co.il/about' }, { field: 'employees', value: '120', source_url: 'https://aqua.co.il/about' }],
  contacts: [{ full_name: 'Dana Levi', job_title: 'VP Sales', source_url: 'https://aqua.co.il/team', quote: 'Dana Levi, VP Sales' }],
};

describe('search templates', () => {
  it('lists active templates with their owner', async () => {
    const db = new FakeDb().table('search_templates', ok([{ ...TEMPLATE, owner: { display_name: 'Shir' } }]));
    const { value } = await call(db, 'list_search_templates');
    expect(value).toEqual([{ id: 4, code: 'JP1', name: 'Japan water', status: 'active', owner: 'Shir', default_batch: 12, freshness_days: 183, has_criteria: true }]);
    expect(db.on('search_templates')[0]?.argsOf('eq')).toEqual(['status', 'active']);
    await call(db, 'list_search_templates', { status: 'all' });
    expect(db.on('search_templates')[1]?.argsOf('eq')).toBeUndefined();
  });

  it('gives one template by code with its criteria and offering names', async () => {
    const db = new FakeDb().table('search_templates', ok(TEMPLATE)).table('search_template_versions', ok(VERSION))
      .table('offerings', ok([{ code: 'IL-01', name_en: 'Market entry', status: 'ready' }]));
    const { value } = await call(db, 'get_search_template', { code: 'jp1' });
    expect(db.on('search_templates')[0]?.argsOf('eq')).toEqual(['code', 'JP1']);
    expect(value.version).toBe(2);
    expect(value.criteria.search_terms).toEqual(['desalination']);
    expect(value.offerings).toEqual([{ code: 'IL-01', name: 'Market entry' }]);
  });

  it('says when a template is missing or not named', async () => {
    expect((await call(new FakeDb().table('search_templates', ok(null)), 'get_search_template', { template_id: 99 })).value).toBe('Search template 99 was not found.');
    expect((await call(new FakeDb(), 'get_search_template', {})).value).toBe('Give template_id or code.');
    const noCriteria = new FakeDb().table('search_templates', ok({ ...TEMPLATE, current_version_id: null }));
    expect((await call(noCriteria, 'get_search_template', { template_id: 4 })).value.criteria).toBeNull();
  });
});

describe('a search session', () => {
  const started = (skipCompanies: string[]) => ok({
    session: { id: 31, status: 'open', batch_size: 12, watch_list_id: null, lead_id: null, companies_checked: 0, candidates_found: 0, cards_created: 0,
      duplicates: 0, filtered: 0, summary: null, error: null },
    template: { id: 4, code: 'JP1', name: 'Japan water', owner_id: 'user-1', freshness_days: 183 },
    version: VERSION, published_after: '2026-06-14', skip: { companies: skipCompanies, excluded: ['Bad Co (bad.com)'] },
  });

  it('starts with the template\'s size and returns criteria, evidence rules and a short skip list', async () => {
    const many = Array.from({ length: 400 }, (_, index) => `Company ${index}`);
    const db = new FakeDb().table('search_templates', ok(TEMPLATE)).fn('start_search_session', started(many));
    const { value } = await call(db, 'start_search_session', { code: 'JP1' });
    expect(db.rpcCalls[0]).toEqual(['start_search_session', { p_template_id: 4, p_batch_size: 12, p_watch_list_id: null, p_lead_id: null }]);
    expect(value).toMatchObject({ session_id: 31, status: 'open', batch_size: 12, published_after: '2026-06-14', template: { code: 'JP1', version: 2 } });
    expect(value.evidence_rules.length).toBeGreaterThan(3);
    expect(value.skip.companies_in_crm.total).toBe(400);
    expect(value.skip.companies_in_crm.newest).toHaveLength(SKIP_LIST_SHOWN);
    expect(value.skip.excluded_companies).toEqual(['Bad Co (bad.com)']);
    expect(value.next).toContain('check_company');
  });

  it('researches one lead again with size 1, and says how a watch-list session goes on', async () => {
    const db = new FakeDb().fn('start_search_session', started([]));
    await call(db, 'start_search_session', { lead_id: 7 });
    expect(db.rpcCalls[0]?.[1]).toEqual({ p_template_id: null, p_batch_size: 1, p_watch_list_id: null, p_lead_id: 7 });
    const listed = new FakeDb().table('search_templates', ok(TEMPLATE)).fn('start_search_session', ok({
      ...(started([]).data as object), session: { ...(started([]).data as { session: object }).session, watch_list_id: 3 } }));
    expect((await call(listed, 'start_search_session', { template_id: 4, watch_list_id: 3, batch_size: 10 })).value.next).toContain('next_watch_list_entries');
    expect((await call(new FakeDb(), 'start_search_session', {})).value).toContain('Give template_id or code');
  });

  it('passes on the database\'s refusal in plain words', async () => {
    const db = new FakeDb().table('search_templates', ok({ ...TEMPLATE, owner_id: null }))
      .fn('start_search_session', refused('Assign an owner to search template JP1 before running it.', '23514'));
    const result = await call(db, 'start_search_session', { template_id: 4 });
    expect(result).toEqual({ isError: true, value: 'Refused by a CRM rule: Assign an owner to search template JP1 before running it.' });
  });

  it('submits a finding to the gate as it is, after checking it', async () => {
    const db = new FakeDb().fn('submit_lead', ok({ result: 'created', lead_id: 55, company_id: 8, status: 'needs_review', flags: [] }));
    const { value } = await call(db, 'submit_lead', { session_id: 31, lead: LEAD });
    expect(value).toEqual({ result: 'created', lead_id: 55, company_id: 8, status: 'needs_review', flags: [] });
    expect(db.rpcCalls[0]).toEqual(['submit_lead', { p_session_id: 31, p_lead: LEAD }]);
  });

  it('refuses a finding with a missing or wrong value before the gate', async () => {
    const db = new FakeDb();
    const { quote: _quote, ...noQuote } = LEAD;
    expect((await call(db, 'submit_lead', { session_id: 31, lead: noQuote })).value).toBe('arguments.lead.quote is required');
    expect((await call(db, 'submit_lead', { session_id: 31, lead: { ...LEAD, verdict: 'great' } })).value).toContain('arguments.lead.verdict must be one of');
    expect((await call(db, 'submit_lead', { session_id: 31, lead: { ...LEAD, published_on: '2027-01-01' } })).value).toBe('lead.published_on is in the future');
    expect((await call(db, 'submit_lead', { session_id: 31, lead: { ...LEAD, facts: [{ field: 'mood', value: 'x', source_url: 'https://a.b' }] } })).isError).toBe(true);
    expect((await call(db, 'submit_lead', { session_id: 31, lead: { ...LEAD, contacts: [...LEAD.contacts, ...LEAD.contacts, ...LEAD.contacts, ...LEAD.contacts] } })).value)
      .toBe('arguments.lead.contacts can have at most 3 items');
    expect(db.rpcCalls).toEqual([]);
  });

  it('records a skipped company and finishes the session', async () => {
    const db = new FakeDb().fn('record_skipped_company', ok({ company_name: 'Old Co', reason: 'stale' }))
      .fn('finish_search_session', ok({ id: 31, status: 'finished', batch_size: 12, watch_list_id: null, lead_id: null, companies_checked: 14, candidates_found: 13,
        cards_created: 9, duplicates: 1, filtered: 3, summary: 'Nine leads.', error: null }));
    await call(db, 'record_skipped_company', { session_id: 31, company_name: 'Old Co', reason: 'stale', source_url: 'https://old.example.com/2019' });
    expect(db.rpcCalls[0]).toEqual(['record_skipped_company', { p_session_id: 31, p_company_name: 'Old Co', p_reason: 'stale', p_website: null, p_detail: null,
      p_source_url: 'https://old.example.com/2019' }]);
    expect((await call(db, 'record_skipped_company', { session_id: 31, company_name: 'X', reason: 'boring' })).isError).toBe(true);
    expect((await call(db, 'finish_search_session', { session_id: 31, status: 'failed' })).value).toBe('A failed session needs the error.');
    const { value } = await call(db, 'finish_search_session', { session_id: 31, status: 'finished', summary: 'Nine leads.' });
    expect(value).toEqual({ session_id: 31, status: 'finished', batch_size: 12, watch_list_id: null, lead_id: null, companies_checked: 14, candidates_found: 13,
      leads_created: 9, duplicates: 1, filtered: 3, summary: 'Nine leads.' });
  });

  it('works through a watch list', async () => {
    const db = new FakeDb().fn('next_watch_list_entries', ok([{ entry_id: 5, name: 'Listed Co' }])).fn('mark_watch_list_checked', ok(1));
    expect((await call(db, 'next_watch_list_entries', { session_id: 31 })).value).toEqual([{ entry_id: 5, name: 'Listed Co' }]);
    expect(db.rpcCalls[0]).toEqual(['next_watch_list_entries', { p_session_id: 31, p_limit: null }]);
    expect((await call(db, 'mark_watch_list_checked', { session_id: 31, entry_ids: [5] })).value).toEqual({ newly_marked: 1 });
    expect((await call(db, 'mark_watch_list_checked', { session_id: 31, entry_ids: [] })).isError).toBe(true);
  });
});

describe('check_company', () => {
  const answer = (over: Record<string, unknown> = {}) => ok({ in_crm: null, excluded: false, exclusion_category: null, on_shepha_list: false,
    recently_checked: [], ...over });
  const inCrm = (leads: unknown[], matched_by = 'domain') => ({ company_id: 8, name: 'Aqua Ltd', website: 'https://aqua.co.il', country: 'Israel', is_client: false,
    matched_by, leads, last_activity: { at: '2026-12-01T09:00:00.000Z', channel: 'note', summary: 'Called' } });

  it('calls the check_company function and adds advice', async () => {
    const db = new FakeDb().fn('check_company', answer({ in_crm: inCrm([{ id: 55, status: 'open', stage: 'approach' }]) }));
    const { value } = await call(db, 'check_company', { name: 'Aqua', website: 'aqua.co.il' });
    expect(db.rpcCalls[0]).toEqual(['check_company', { p_name: 'Aqua', p_website: 'aqua.co.il', p_registry: null, p_country: null }]);
    expect(value.in_crm.leads[0]).toEqual({ id: 55, status: 'open', stage: 'approach' });
    expect(value.advice).toContain('already has an initiative in play');
    expect(db.queries).toEqual([]);
  });

  it('advises from each answer', async () => {
    const advice = async (over: Record<string, unknown>) =>
      (await call(new FakeDb().fn('check_company', answer(over)), 'check_company', { name: 'X', registry_number: '51-234567-8', hq_country: 'Japan' })).value.advice;
    expect(await advice({ on_shepha_list: true, excluded: true })).toContain('shepha_exclusion');
    expect(await advice({ excluded: true, exclusion_category: 'Client' })).toContain('excluded companies');
    expect(await advice({ in_crm: inCrm([{ id: 1, status: 'lost', stage: null }], 'name') })).toContain('same name');
    expect(await advice({ in_crm: inCrm([{ id: 1, status: 'lost', stage: null }]) })).toContain('may be submitted');
    expect(await advice({ recently_checked: [{ session_id: 3, template_code: 'IN1', at: '2026-12-01', reason: 'stale' }] })).toContain('checked recently');
    expect(await advice({})).toContain('may be submitted');
  });

  it('passes on a refusal', async () => {
    const db = new FakeDb().fn('check_company', refused('Only a listed person or their agent can do this.', '42501'));
    expect((await call(db, 'check_company', { name: 'X' })).value).toBe('Not allowed: Only a listed person or their agent can do this.');
  });
});
