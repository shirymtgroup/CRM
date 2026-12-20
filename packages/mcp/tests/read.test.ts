import { describe, expect, it } from 'vitest';
import { FakeDb, ok } from './fakeDb.ts';
import { call } from './helpers.ts';

describe('reading the CRM', () => {
  it('searches companies by name or website with paging', async () => {
    const db = new FakeDb().table('companies', ok([{ id: 1, name: 'Aqua' }], 41));
    const { value } = await call(db, 'search_companies', { query: 'aqua, (ltd)', country: 'Israel', sector: 'agri_food', is_client: false, limit: 20, offset: 20 });
    expect(value).toEqual({ total: 41, offset: 20, rows: [{ id: 1, name: 'Aqua' }], next_offset: 21 });
    const query = db.on('companies')[0];
    expect(query?.argsOf('or')).toEqual(['name.ilike.*aqua   ltd*,website.ilike.*aqua   ltd*,other_names.cs.{"aqua   ltd"}']);
    expect(query?.argsOf('range')).toEqual([20, 39]);
    expect(query?.calls).toContainEqual(['eq', 'is_client', false]);
    expect((await call(db, 'search_companies', { query: '(,)' })).value).toBe('query has no letters or digits');
    const all = new FakeDb().table('companies', ok([], 0));
    expect((await call(all, 'search_companies')).value.next_offset).toBeNull();
    expect(all.on('companies')[0]?.argsOf('order')).toEqual(['id', { ascending: false }]);
  });

  it('gives a company with people, leads, tasks, timeline and exclusion', async () => {
    const db = new FakeDb().table('companies', ok({ id: 8, name: 'Aqua' })).table('contacts', ok([{ id: 3, full_name: 'Dana', email: 'dana@aqua.co.il' }]))
      .table('leads', ok([{ id: 55 }])).table('tasks', ok([])).table('activities', ok([{ id: 1, summary: 'x'.repeat(400) }])).table('exclusions', ok(null));
    const { value } = await call(db, 'get_company', { company_id: 8 });
    expect(value.contacts[0].email).toBe('dana@aqua.co.il');
    expect(value.timeline[0].summary).toHaveLength(300);
    expect(value.excluded).toBe(false);
    expect((await call(new FakeDb().table('companies', ok(null)), 'get_company', { company_id: 9 })).value).toBe('Company 9 was not found.');
  });

  it('gives a lead with its drafts, people, tasks and timeline', async () => {
    const db = new FakeDb().table('leads', ok({ id: 55, company_id: 8, status: 'open' })).table('drafts', ok([{ id: 2 }])).table('contacts', ok([]))
      .table('tasks', ok([])).table('activities', ok([]));
    const { value } = await call(db, 'get_lead', { lead_id: 55 });
    expect(value).toEqual({ lead: { id: 55, company_id: 8, status: 'open' }, drafts: [{ id: 2 }], people: [], tasks: [], timeline: [] });
    expect((await call(new FakeDb().table('leads', ok(null)), 'get_lead', { lead_id: 1 })).value).toBe('Lead 1 was not found.');
  });

  it('lists leads with filters, the person\'s own when asked', async () => {
    const db = new FakeDb().table('leads', ok([{ id: 1, business_need: 'y'.repeat(250) }], 1));
    const { value } = await call(db, 'list_leads', { status: ['needs_review'], stage: 'approach', mine: true, search_template_id: 4, company_id: 8, search_session_id: 31 });
    expect(value.rows[0].business_need).toHaveLength(200);
    expect(db.on('leads')[0]?.calls).toEqual(expect.arrayContaining([['in', 'status', ['needs_review']], ['eq', 'owner_id', 'user-1'], ['eq', 'stage', 'approach'],
      ['eq', 'search_template_id', 4], ['eq', 'company_id', 8], ['eq', 'search_session_id', 31]]));
    expect((await call(db, 'list_leads', { status: ['maybe'] })).isError).toBe(true);
  });

  it('lists drafts and tasks', async () => {
    const db = new FakeDb().table('drafts', ok([{ id: 1, content: 'z'.repeat(500) }], 1)).table('tasks', ok([{ id: 4 }], 1));
    const drafts = await call(db, 'list_drafts', { status: 'pending', kind: 'first_approach', lead_id: 55, mine: true });
    expect(drafts.value.rows[0].content).toHaveLength(400);
    expect(db.on('drafts')[0]?.calls).toContainEqual(['eq', 'created_by', 'user-1']);
    await call(db, 'list_tasks');
    expect(db.on('tasks')[0]?.calls).toEqual(expect.arrayContaining([['eq', 'assignee_id', 'user-1'], ['eq', 'done', false]]));
    await call(db, 'list_tasks', { mine: false, include_done: true, lead_id: 55, company_id: 8 });
    expect(db.on('tasks')[1]?.calls).not.toContainEqual(['eq', 'done', false]);
  });

  it('lists search sessions with their skip reasons counted', async () => {
    const db = new FakeDb().table('search_sessions', ok([{ id: 31, status: 'finished', cards_created: 9, summary: 'ok', template: { code: 'JP1' },
      skipped: [{ reason: 'stale' }, { reason: 'stale' }, { reason: 'excluded' }] }], 1));
    const { value } = await call(db, 'list_search_sessions', { search_template_id: 4, status: 'finished', mine: true });
    expect(value.rows[0]).toEqual({ id: 31, status: 'finished', template: 'JP1', leads_created: 9, summary: 'ok', skip_reasons: { stale: 2, excluded: 1 } });
  });

  it('gives a session\'s whole summary, which the next run learns from', async () => {
    const summary = 'Worked: … '.repeat(450);
    const db = new FakeDb().table('search_sessions', ok([{ id: 32, status: 'finished', cards_created: 0, summary, template: null, skipped: [] }], 1));
    const { value } = await call(db, 'list_search_sessions');
    expect(value.rows[0].summary).toBe(summary);
  });
});
