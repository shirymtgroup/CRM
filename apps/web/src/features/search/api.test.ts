import { describe, expect, it } from 'vitest';
import { answerTables, failed, fakeQuery, ok, runQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { recordSearchQuery, searchRecords } from './api.ts';

const lead = (id: number, need: string, status = 'open') => ({ id, business_need: need, target_country: 'India', status });
const company = (id: number, name: string, accepted_leads: unknown[] = []) => ({ id, name, industry: 'Water', country: 'Israel', accepted_leads });
const person = (id: number, name: string, changes: Record<string, unknown> = {}) => ({
  id, full_name: name, job_title: 'CEO', email: null, company: { id: 7, name: 'AquaPure', origin: 'manual', accepted_leads: [] }, ...changes });

describe('searchRecords', () => {
  it('asks nothing for less than two characters', async () => {
    await expect(searchRecords(' a ')).resolves.toEqual([]);
    expect(fakeSupabase.from).not.toHaveBeenCalled();
    expect(recordSearchQuery('a').enabled).toBe(false);
    expect(recordSearchQuery(' AB ')).toMatchObject({ enabled: true, queryKey: ['companies', 'quick-search', 'ab'] });
  });

  it('finds companies by name or website, people by name or e-mail and open leads by their need', async () => {
    const { companies, contacts, leads } = answerTables({ companies: ok([]), contacts: ok([]), leads: ok([]) });
    await runQuery(recordSearchQuery('aqua'));
    expect(companies[0]?.calls).toContainEqual(['ilike', 'name', 'aqua%']);
    expect(companies[1]?.calls).toContainEqual(['or', 'name.ilike."*aqua*",website.ilike."*aqua*"']);
    // A company found by research shows only once a lead of it was accepted.
    for (const query of companies) expect(query.calls).toContainEqual(['or', 'origin.eq.manual,accepted_leads.not.is.null']);
    expect(contacts[0]?.calls).toContainEqual(['ilike', 'full_name', 'aqua%']);
    expect(contacts[1]?.calls).toContainEqual(['or', 'full_name.ilike."*aqua*",email.ilike."*aqua*"']);
    for (const query of contacts) expect(query.calls).toContainEqual(['eq', 'status', 'confirmed']);
    expect(leads[0]?.calls).toContainEqual(['eq', 'status', 'open']);
  });

  it('lists companies, people, then leads, with the open leads of a company that matches', async () => {
    answerTables({
      companies: ok([company(7, 'AquaPure', [lead(12, 'A distributor'), lead(13, 'Old need', 'lost')])]),
      contacts: ok([person(5, 'Noa Aqua')]),
      leads: ok([{ ...lead(12, 'A distributor'), company: { name: 'AquaPure' } }, { ...lead(20, 'Aqua parts'), company: { name: 'Blue River' } }]),
    });
    await expect(searchRecords('aqua')).resolves.toEqual([
      { kind: 'company', id: 7, title: 'AquaPure', detail: 'Water · Israel', to: '/companies/7' },
      { kind: 'person', id: 5, title: 'Noa Aqua', detail: 'CEO · AquaPure', to: '/companies/7' },
      { kind: 'lead', id: 12, title: 'A distributor', detail: 'AquaPure · India', to: '/leads/12' },
      { kind: 'lead', id: 20, title: 'Aqua parts', detail: 'Blue River · India', to: '/leads/20' },
    ]);
  });

  it('puts names that start with the text first', async () => {
    answerTables({ companies: ok([company(1, 'Megagalil'), company(2, 'The Gal Group'), company(3, 'Galil Food')]), contacts: ok([]), leads: ok([]) });
    expect((await searchRecords('gal')).map((record) => record.title)).toEqual(['Galil Food', 'The Gal Group', 'Megagalil']);
  });

  it('finds a name that begins with the text also when many web addresses hold it', async () => {
    const sites = Array.from({ length: 16 }, (_, index) => company(index + 1, `Aaa ${index}`));
    const first = fakeQuery(ok([company(99, 'Comax')]));
    const rest = fakeQuery(ok(sites));
    const answers = [first, rest];
    fakeSupabase.from.mockImplementation((table: string) => (table === 'companies' ? answers.shift() : fakeQuery(ok([]))));
    const found = await searchRecords('com');
    expect(found).toHaveLength(8);
    expect(found[0]).toMatchObject({ kind: 'company', id: 99, title: 'Comax' });
  });

  it('leaves out the people of a research company nobody accepted yet', async () => {
    const hidden = { id: 9, name: 'Hidden', origin: 'research', accepted_leads: [] };
    answerTables({
      companies: ok([]), leads: ok([]),
      contacts: ok([person(1, 'Dana', { company: hidden }), person(2, 'Danit', { company: { ...hidden, accepted_leads: [{ id: 1 }] } }), person(3, 'Dan', { company: null })]),
    });
    expect((await searchRecords('dan')).map((record) => record.title)).toEqual(['Danit']);
  });

  it('fails as a whole when one of the reads fails', async () => {
    answerTables({ companies: ok([]), contacts: failed('permission denied'), leads: ok([]) });
    await expect(searchRecords('dan')).rejects.toThrow('permission denied');
  });
});
