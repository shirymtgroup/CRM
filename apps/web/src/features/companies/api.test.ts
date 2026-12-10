import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import {
  companiesListQuery, companyDetailQuery, companyDuplicatesQuery, companyIndustriesQuery, containsPattern, createCompany, deleteCompany, readMarkets,
  saveCompanyMarket, updateCompany,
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
    revenue_usd_max: null, is_client: false, origin: 'manual', updated_at: '2026-12-01T00:00:00+00:00',
  };

  it('lists by name, hides research companies without an accepted lead (R-CO-05) and counts role-checked confirmed contacts', async () => {
    const extras = { people: [], open_leads: [], markets: {} };
    const none = { in_flow: false, main_contact: null, open_leads: 0, open_lead_value: 0, last_activity_at: row.updated_at, markets: {} };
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
    expect(query?.argsOf('select')?.[0]).toContain('verified_contacts:contacts(count), accepted_leads:leads(id)');
    expect(query?.argsOf('select')?.[0]).toContain('open_leads:leads(expected_value_usd, last_activity_at)');
    expect(query?.calls.slice(1)).toEqual([
      ['eq', 'verified_contacts.verified', true], ['eq', 'verified_contacts.status', 'confirmed'], ACCEPTED, ['eq', 'people.status', 'confirmed'],
      ['eq', 'open_leads.status', 'open'],
      ['order', 'verified', { referencedTable: 'people', ascending: false }], ['order', 'full_name', { referencedTable: 'people' }],
      VISIBLE, ['order', 'name'], ['limit', 500],
    ]);
  });

  it('gives the main contact, the open leads together and the latest activity', async () => {
    const india = { status: 'exploring', fit: 'fit', note: null, source_url: null, checked_at: null };
    answerTables({
      companies: ok([{
        ...row, verified_contacts: [], accepted_leads: [],
        people: [{ id: 5, full_name: 'Noa Levi' }, { id: 6, full_name: 'Avi Mor' }],
        open_leads: [
          { expected_value_usd: 1000, last_activity_at: '2026-12-05T00:00:00+00:00' }, { expected_value_usd: 500, last_activity_at: '2026-11-01T00:00:00+00:00' },
          { expected_value_usd: 0, last_activity_at: null },
        ],
        markets: { india },
      }]),
    });
    const [listed] = await runQuery(companiesListQuery());
    expect(listed).toMatchObject({
      main_contact: { id: 5, full_name: 'Noa Levi' }, open_leads: 3, open_lead_value: 1500, last_activity_at: '2026-12-05T00:00:00+00:00',
      markets: { india },
    });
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

  it("replaces the market's entry on the company, keeps its source and the other markets", async () => {
    const { companies } = answerTables({ companies: ok({ id: 7 }) });
    await expect(saveCompanyMarket(7, { india, japan }, { market: 'india', status: 'exploring', fit: 'fit', note: '  ' })).resolves.toEqual({ id: 7 });
    const [query] = companies;
    expect(query?.calls.slice(1)).toEqual([['eq', 'id', 7], ['select'], ['single']]);
    expect(query?.argsOf('update')).toEqual([{
      markets: {
        japan,
        india: { status: 'exploring', fit: 'fit', note: null, source_url: 'https://example.com/india', checked_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/) },
      },
    }]);
  });

  it('adds a market that was not known, with its trimmed note and no source', async () => {
    const { companies } = answerTables({ companies: ok({ id: 7 }) });
    await saveCompanyMarket(7, {}, { market: 'china', status: 'unknown', fit: 'unknown', note: ' asked ' });
    expect(companies[0]?.argsOf('update')).toEqual([{ markets: { china: expect.objectContaining({ note: 'asked', source_url: null }) } }]);
  });

  it('throws what the database refuses', async () => {
    answerTables({ companies: failed('violates check constraint') });
    await expect(saveCompanyMarket(7, {}, { market: 'india', status: 'exploring', fit: 'fit' })).rejects.toThrow('check constraint');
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
