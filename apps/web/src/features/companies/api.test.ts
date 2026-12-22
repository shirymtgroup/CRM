import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import {
  companiesListQuery, companyDetailQuery, companyDuplicatesQuery, companyIndustriesQuery, completeNextStep, containsPattern, createCompany, deleteCompany,
  mandateOptionsQuery, readMarkets, saveCompanyMarket, saveNextStep, searchCompanies, setCompanyOwner, setNextStepDate, setTrackerStatus, updateCompany,
} from './api.ts';

const VISIBLE = ['or', 'origin.eq.manual,accepted_leads.not.is.null'];
const ACCEPTED = ['in', 'accepted_leads.status', ['open', 'won', 'lost']];

describe('containsPattern', () => {
  it('wraps the text in wildcards and quotes, so commas and brackets are harmless', () => {
    expect(containsPattern('  Teva, Ltd (IL) ')).toBe('"*Teva, Ltd (IL)*"');
  });

  it('replaces the characters that would break or widen the filter', () => {
    expect(containsPattern('a"b\\c%d*e')).toBe('"*a_b_c_d_e*"');
  });
});

describe('companiesListQuery', () => {
  const row = {
    id: 1, name: 'Arava', industry: 'agri', country: 'Israel', website: null, employees_min: 40, employees_max: 40, revenue_usd_min: null,
    revenue_usd_max: null, is_client: false, origin: 'manual', updated_at: '2026-12-01T00:00:00+00:00', description: null, notes: null,
    original_disqualification: null, search_template_codes: [], outreach_owner_id: null,
  };
  const extras = { reapproach: null, people: [], open_leads: [], markets: {}, board_leads: [], open_tasks: [], outbound: [] };
  const none = {
    reapproach: null, in_flow: false, main_contact: null, contacts: [], open_leads: 0, open_lead_value: 0, last_activity_at: row.updated_at, markets: {},
    current_lead: null, board_status: 'no_lead', owner_id: null, next_step: null, touches: 0, last_touch_at: null,
  };
  const lead = (extra: Record<string, unknown>) => ({
    id: 1, status: 'open', stage: 'approach', close_reason: null, approach_step: null, owner_id: 'shir', close_note: null, created_at: '2026-12-01', ...extra,
  });

  it('lists by name, hides research companies without an accepted lead (R-CO-05) and counts role-checked confirmed contacts', async () => {
    const { companies } = answerTables({
      companies: ok([
        { ...row, verified_contacts: [{ count: 2 }], accepted_leads: [], ...extras },
        { ...row, id: 2, verified_contacts: [], accepted_leads: [{ id: 9 }], ...extras },
      ]),
    });
    const options = companiesListQuery();
    expect(options.queryKey).toEqual(['companies', 'list', { search: '', industry: '', clientsOnly: false }]);
    await expect(runQuery(options)).resolves.toEqual([{ ...row, verified_contacts: 2, ...none }, { ...row, id: 2, verified_contacts: 0, ...none, in_flow: true }]);
    const [query] = companies;
    const select = String(query?.argsOf('select')?.[0]);
    for (const part of [
      'reapproach, original_disqualification, search_template_codes, outreach_owner_id', 'verified_contacts:contacts(count), accepted_leads:leads(id)',
      'people:contacts(id, full_name, job_title, email, phone, linkedin_url)', 'open_leads:leads(expected_value_usd, last_activity_at)',
      'board_leads:leads(id, status, stage, close_reason, approach_step, owner_id, close_note, created_at)',
      'open_tasks:tasks(id, description, due_date, assignee_id)', 'outbound:activities(occurred_at)',
    ]) expect(select).toContain(part);
    expect(query?.calls.slice(1)).toEqual([
      ['eq', 'verified_contacts.verified', true], ['eq', 'verified_contacts.status', 'confirmed'], ACCEPTED, ['eq', 'people.status', 'confirmed'],
      ['is', 'people.opted_out_at', null],
      ['eq', 'open_leads.status', 'open'], ['eq', 'open_tasks.done', false], ['eq', 'open_tasks.is_client_commitment', false],
      ['eq', 'outbound.direction', 'outbound'],
      ['order', 'verified', { referencedTable: 'people', ascending: false }], ['order', 'full_name', { referencedTable: 'people' }],
      VISIBLE, ['order', 'name'], ['limit', 500],
    ]);
  });

  it('gives the main contact, the open leads together and the latest activity', async () => {
    const india = { status: 'exploring', fit: 'fit', note: null, source_url: null, checked_at: null };
    const noa = { id: 5, full_name: 'Noa Levi', job_title: 'CEO', email: null, phone: null, linkedin_url: null };
    answerTables({
      companies: ok([{
        ...row, ...extras, verified_contacts: [], accepted_leads: [],
        people: [noa, { ...noa, id: 6, full_name: 'Avi Mor' }],
        open_leads: [
          { expected_value_usd: 1000, last_activity_at: '2026-12-05T00:00:00+00:00' }, { expected_value_usd: 500, last_activity_at: '2026-11-01T00:00:00+00:00' },
          { expected_value_usd: 0, last_activity_at: null },
        ],
        markets: { india },
      }]),
    });
    const [listed] = await runQuery(companiesListQuery());
    expect(listed).toMatchObject({ main_contact: noa, open_leads: 3, open_lead_value: 1500, last_activity_at: '2026-12-05T00:00:00+00:00', markets: { india } });
    expect(listed?.contacts).toHaveLength(2);
  });

  it('reads the board: status and owner from the current lead, the next step, the touches and approach-again', async () => {
    answerTables({
      companies: ok([
        {
          ...row, ...extras, verified_contacts: [], accepted_leads: [], reapproach: 'check_first', outreach_owner_id: 'omer',
          board_leads: [lead({ id: 1, status: 'lost', close_reason: 'no_answer', created_at: '2026-12-09' }), lead({ id: 2, approach_step: 'email_sent', created_at: '2026-11-01' })],
          open_tasks: [{ id: 8, description: 'Later', due_date: null, assignee_id: null }, { id: 9, description: 'Soon', due_date: '2026-12-22', assignee_id: null }],
          outbound: [{ occurred_at: '2026-12-02T08:00:00Z' }, { occurred_at: '2026-12-10T08:00:00Z' }],
        },
        { ...row, ...extras, id: 2, verified_contacts: [], accepted_leads: [], reapproach: 'maybe', outreach_owner_id: 'omer' },
      ]),
    });
    const [first, second] = await runQuery(companiesListQuery());
    expect(first).toMatchObject({
      reapproach: 'check_first', current_lead: { id: 2 }, board_status: 'email_sent', owner_id: 'shir', next_step: { id: 9, description: 'Soon' }, touches: 2,
      last_touch_at: '2026-12-10T08:00:00Z',
    });
    expect(second).toMatchObject({ reapproach: null, current_lead: null, board_status: 'no_lead', owner_id: 'omer', next_step: null, touches: 0 });
  });

  it('adds the search, the industry and the clients-only filter', async () => {
    const { companies } = answerTables({ companies: ok([]) });
    const options = companiesListQuery({ search: ' tev ', industry: 'pharma', clientsOnly: true });
    expect(options.queryKey).toEqual(['companies', 'list', { search: 'tev', industry: 'pharma', clientsOnly: true }]);
    await runQuery(options);
    expect(companies[0]?.calls).toEqual(expect.arrayContaining([
      VISIBLE, ['or', 'name.ilike."*tev*",notes.ilike."*tev*"'], ['eq', 'industry', 'pharma'], ['eq', 'is_client', true],
    ]));
  });

  it('throws what Supabase reports', async () => {
    answerTables({ companies: failed('permission denied for table companies') });
    await expect(runQuery(companiesListQuery())).rejects.toThrow('permission denied for table companies');
  });
});

describe('mandateOptionsQuery', () => {
  it('reads the template codes by code', async () => {
    const { search_templates } = answerTables({ search_templates: ok([{ code: 'SH1', name: 'India' }]) });
    const options = mandateOptionsQuery();
    expect(options.queryKey).toEqual(['search_templates', 'codes']);
    await expect(runQuery(options)).resolves.toEqual([{ code: 'SH1', name: 'India' }]);
    expect(search_templates[0]?.calls).toEqual([['select', 'code, name'], ['order', 'code']]);
  });
});

describe('the board writes', () => {
  const LEAD = { id: 41, status: 'open', stage: 'approach', close_reason: null, approach_step: null, owner_id: 'shir', close_note: null, created_at: '2026-12-01' };
  const TASK = { id: 71, description: 'Old', due_date: null, assignee_id: 'shir' };

  it('sets the tracker status through the gate, with a note only when there is one', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: LEAD, error: null });
    await expect(setTrackerStatus(4, 'email_sent')).resolves.toEqual(LEAD);
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('set_tracker_status', { p_company_id: 4, p_status: 'email_sent' });
    await setTrackerStatus(4, 'not_interested', '  Budget frozen ');
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('set_tracker_status', { p_company_id: 4, p_status: 'not_interested', p_note: 'Budget frozen' });
    await setTrackerStatus(4, 'meeting', '   ');
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('set_tracker_status', { p_company_id: 4, p_status: 'meeting' });
  });

  it('reports a refusal of the gate', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Agents cannot change the board status.', code: '42501' } });
    await expect(setTrackerStatus(4, 'email_sent')).rejects.toThrow('Agents cannot change the board status.');
  });

  it('sets the owner of the lead through assign_lead and of the company, or only of the company without a lead', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: LEAD, error: null });
    const { companies } = answerTables({ companies: ok({ id: 4 }) });
    await setCompanyOwner({ id: 4, current_lead: LEAD }, 'omer');
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('assign_lead', { p_lead_id: 41, p_owner_id: 'omer' });
    expect(companies[0]?.calls).toEqual([['update', { outreach_owner_id: 'omer' }], ['eq', 'id', 4], ['select'], ['single']]);
    fakeSupabase.rpc.mockClear();
    await setCompanyOwner({ id: 4, current_lead: null }, 'omer');
    await setCompanyOwner({ id: 4, current_lead: LEAD }, null);
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
    expect(companies[2]?.argsOf('update')).toEqual([{ outreach_owner_id: null }]);
  });

  it('does not change the company when assign_lead refuses', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'The owner must be a listed person.' } });
    const { companies } = answerTables({ companies: ok({ id: 4 }) });
    await expect(setCompanyOwner({ id: 4, current_lead: LEAD }, 'ghost')).rejects.toThrow('The owner must be a listed person.');
    expect(companies).toHaveLength(0);
  });

  it('updates the text of the next-step task, or creates it for the owner (else me) on the current lead', async () => {
    const { tasks } = answerTables({ tasks: ok(TASK) });
    await saveNextStep({ id: 4, next_step: TASK, owner_id: 'omer', current_lead: LEAD }, ' Call Noa ', 'me');
    expect(tasks[0]?.calls).toEqual([['update', { description: 'Call Noa' }], ['eq', 'id', 71], ['select'], ['single']]);
    await saveNextStep({ id: 4, next_step: null, owner_id: 'omer', current_lead: LEAD }, 'Intro call', 'me');
    expect(tasks[1]?.argsOf('insert')).toEqual([{ company_id: 4, lead_id: 41, description: 'Intro call', assignee_id: 'omer', due_date: null, is_client_commitment: false }]);
    await saveNextStep({ id: 4, next_step: null, owner_id: null, current_lead: null }, 'Intro call', 'me');
    expect(tasks[2]?.argsOf('insert')).toEqual([{ company_id: 4, lead_id: null, description: 'Intro call', assignee_id: 'me', due_date: null, is_client_commitment: false }]);
  });

  it('never deletes a next step: empty text writes nothing', async () => {
    const { tasks } = answerTables({ tasks: ok(TASK) });
    await expect(saveNextStep({ id: 4, next_step: TASK, owner_id: null, current_lead: null }, '   ', 'me')).resolves.toBeNull();
    expect(tasks).toHaveLength(0);
  });

  it('sets the due date of the next step, and marks it done through complete_tasks', async () => {
    const { tasks } = answerTables({ tasks: ok(TASK) });
    await setNextStepDate({ next_step: TASK }, '2026-12-30');
    expect(tasks[0]?.calls).toEqual([['update', { due_date: '2026-12-30' }], ['eq', 'id', 71], ['select'], ['single']]);
    await expect(setNextStepDate({ next_step: null }, '2026-12-30')).resolves.toBeNull();
    expect(tasks).toHaveLength(1);
    fakeSupabase.rpc.mockResolvedValue({ data: 1, error: null });
    await expect(completeNextStep({ next_step: TASK })).resolves.toBe(1);
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('complete_tasks', { p_ids: [71] });
    await expect(completeNextStep({ next_step: null })).resolves.toBe(0);
  });

  it('writes the company columns the board edits', async () => {
    const { companies } = answerTables({ companies: ok({ id: 4 }) });
    await updateCompany(4, { reapproach: 'do_not_approach', search_template_codes: ['SH1', 'SH3'], original_disqualification: 'Too small' });
    expect(companies[0]?.calls).toEqual([
      ['update', { reapproach: 'do_not_approach', search_template_codes: ['SH1', 'SH3'], original_disqualification: 'Too small' }], ['eq', 'id', 4], ['select'], ['single'],
    ]);
  });
});

describe('companyIndustriesQuery', () => {
  it('gives each industry of the listed companies once', async () => {
    const { companies } = answerTables({
      companies: ok([{ industry: 'agri', accepted_leads: [] }, { industry: 'agri', accepted_leads: [] }, { industry: 'pharma', accepted_leads: [{ id: 1 }] }]),
    });
    const options = companyIndustriesQuery();
    expect(options.queryKey).toEqual(['companies', 'industries']);
    await expect(runQuery(options)).resolves.toEqual(['agri', 'pharma']);
    expect(companies[0]?.calls).toEqual([['select', 'industry, accepted_leads:leads(id)'], ACCEPTED, VISIBLE, ['order', 'industry']]);
  });
});

describe('companyDetailQuery', () => {
  it('reads the company with its people, leads, exclusion and markets in one request', async () => {
    const detail = { id: 7, name: 'Arava', contacts: [], leads: [], excluded: [], markets: { japan: { status: 'not_active', fit: 'no_fit' } } };
    const { companies } = answerTables({ companies: ok(detail) });
    const options = companyDetailQuery(7);
    expect(options.queryKey).toEqual(['companies', 'detail', 7]);
    await expect(runQuery(options)).resolves.toEqual({
      ...detail, markets: { japan: { status: 'not_active', fit: 'no_fit', note: null, source_url: null, checked_at: null } },
    });
    const [query] = companies;
    const select = String(query?.argsOf('select')?.[0]);
    for (const part of ['*, contacts(*)', 'leads(id, status, stage, origin, business_need', 'excluded:exclusions(id, reason)']) expect(select).toContain(part);
    expect(query?.calls).toEqual(expect.arrayContaining([
      ['eq', 'id', 7],
      ['eq', 'excluded.kind', 'company'],
      ['order', 'created_at', { referencedTable: 'leads', ascending: false }],
      ['order', 'verified', { referencedTable: 'contacts', ascending: false }],
      ['order', 'full_name', { referencedTable: 'contacts' }],
      ['maybeSingle'],
    ]));
  });

  it('is null when there is no such company', async () => {
    answerTables({ companies: ok(null) });
    await expect(runQuery(companyDetailQuery(404))).resolves.toBeNull();
  });
});

describe('readMarkets', () => {
  it('keeps the known markets with a known status and fit, and nothing else', () => {
    expect(readMarkets({
      india: { status: 'distributor', fit: 'fit', note: 'Two offices', source_url: 'https://example.com', checked_at: '2026-12-01T00:00:00.000Z' },
      japan: { status: 'sleeping', fit: 'fit' },
      china: 'yes',
      mars: { status: 'distributor', fit: 'fit' },
      thailand_vietnam: { status: 'not_active', fit: 'no_fit', note: 3 },
    })).toEqual({
      india: { status: 'distributor', fit: 'fit', note: 'Two offices', source_url: 'https://example.com', checked_at: '2026-12-01T00:00:00.000Z' },
      thailand_vietnam: { status: 'not_active', fit: 'no_fit', note: null, source_url: null, checked_at: null },
    });
    expect(readMarkets(null)).toEqual({});
    expect(readMarkets([])).toEqual({});
  });
});

describe('companyDuplicatesQuery', () => {
  it('looks for the same name or a website on the same domain', async () => {
    const found = [{ id: 3, name: 'Arava', website: 'https://arava.co.il' }];
    const { companies } = answerTables({ companies: ok(found) });
    const options = companyDuplicatesQuery({ name: ' Arava "Ltd" ', website: 'https://www.Arava.co.il/about' });
    expect(options.queryKey).toEqual(['companies', 'duplicates', { name: 'arava "ltd"', domain: 'arava.co.il' }]);
    await expect(runQuery(options)).resolves.toEqual(found);
    expect(companies[0]?.calls).toEqual([
      ['select', 'id, name, website'], ['or', 'name.ilike."Arava _Ltd_",website.ilike."*arava.co.il*"'], ['order', 'name'], ['limit', 5],
    ]);
  });

  it('asks nothing while there is neither a name nor a website', async () => {
    const { companies } = answerTables({ companies: ok([]) });
    await expect(runQuery(companyDuplicatesQuery({ name: '  ', website: '' }))).resolves.toEqual([]);
    expect(companies).toHaveLength(0);
  });
});

describe('saveCompanyMarket', () => {
  const japan = { status: 'not_active', fit: 'no_fit', note: null, source_url: null, checked_at: null } as const;
  const india = { status: 'distributor', fit: 'fit', note: 'old', source_url: 'https://example.com/india', checked_at: '2026-01-01T00:00:00.000Z' } as const;

  it("replaces the market's entry on the company, keeps its source and the other markets as they are stored now", async () => {
    const stored = { id: 7, markets: { india, japan } };
    const { companies } = answerTables({ companies: ok(stored) });
    await expect(saveCompanyMarket(7, { market: 'india', status: 'exploring', fit: 'fit', note: '  ' })).resolves.toEqual(stored);
    const [read, query] = companies;
    expect(read?.calls).toEqual([['select', 'markets'], ['eq', 'id', 7], ['single']]);
    expect(query?.calls.slice(1)).toEqual([['eq', 'id', 7], ['select'], ['single']]);
    expect(query?.argsOf('update')).toEqual([{
      markets: {
        japan,
        india: { status: 'exploring', fit: 'fit', note: null, source_url: 'https://example.com/india', checked_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/) },
      },
    }]);
  });

  it('adds a market that was not known, with its trimmed note and no source', async () => {
    const { companies } = answerTables({ companies: ok({ id: 7, markets: {} }) });
    await saveCompanyMarket(7, { market: 'china', status: 'unknown', fit: 'unknown', note: ' asked ' });
    expect(companies[1]?.argsOf('update')).toEqual([{ markets: { china: expect.objectContaining({ note: 'asked', source_url: null }) } }]);
  });

  it('throws what the database refuses', async () => {
    answerTables({ companies: failed('violates check constraint') });
    await expect(saveCompanyMarket(7, { market: 'india', status: 'exploring', fit: 'fit' })).rejects.toThrow('check constraint');
  });
});

describe('searchCompanies', () => {
  it('finds a name typed with a comma or brackets, and gives the wildcards no meaning', async () => {
    const { companies } = answerTables({ companies: ok([{ id: 7, name: 'Acme, Inc. (IL)' }]) });
    await searchCompanies(' Acme, Inc. (IL) ');
    expect(companies[0]?.calls).toContainEqual(['ilike', 'name', '%Acme, Inc. (IL)%']);
    await searchCompanies('50%*');
    expect(companies[1]?.calls).toContainEqual(['ilike', 'name', '%50__%']);
    await expect(searchCompanies('  ')).resolves.toEqual([]);
    expect(companies).toHaveLength(2);
  });
});

describe('writing companies', () => {
  const input = { name: 'Arava', industry: 'agri', country: 'Israel' };

  it('creates a company and returns the stored row', async () => {
    const { companies } = answerTables({ companies: ok({ id: 3, ...input }) });
    await expect(createCompany(input)).resolves.toEqual({ id: 3, ...input });
    expect(companies[0]?.calls).toEqual([['insert', input], ['select'], ['single']]);
  });

  it('updates one company by id', async () => {
    const { companies } = answerTables({ companies: ok({ id: 3, ...input, is_client: true }) });
    await updateCompany(3, { is_client: true });
    expect(companies[0]?.calls).toEqual([['update', { is_client: true }], ['eq', 'id', 3], ['select'], ['single']]);
  });

  it('deletes one company by id', async () => {
    const { companies } = answerTables({ companies: ok(null) });
    await expect(deleteCompany(3)).resolves.toBeUndefined();
    expect(companies[0]?.calls).toEqual([['delete'], ['eq', 'id', 3]]);
  });

  it('throws what the database refuses', async () => {
    answerTables({ companies: failed('new row violates check constraint "companies_text_limits"') });
    await expect(createCompany(input)).rejects.toThrow('companies_text_limits');
    await expect(updateCompany(3, { name: '' })).rejects.toThrow('companies_text_limits');
    await expect(deleteCompany(3)).rejects.toThrow('companies_text_limits');
  });
});
