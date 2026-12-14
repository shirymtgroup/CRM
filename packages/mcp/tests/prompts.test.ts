import { describe, expect, it } from 'vitest';
import { promptMarkdown } from '../src/domain.ts';
import { getPrompt, listPrompts } from '../src/prompts.ts';
import { criteriaOf } from '../src/tools/research.ts';
import { DbError } from '../src/db.ts';
import { FakeDb, context, ok, refused } from './fakeDb.ts';

const TEMPLATE = { id: 4, code: 'JP1', name: 'Japan water', status: 'active', owner_id: 'user-1', default_batch: 12, freshness_days: 183,
  default_deal_model: null, current_version_id: 9 };
const VERSION = { id: 9, version: 2, target_countries: ['Japan'], need_types: ['market_entry_distribution'], extra_needs: [], accept_rule: 'Dated plan',
  false_positives: [], employees_min: null, employees_max: null, revenue_min_usd: null, revenue_max_usd: null, revenue_floor_usd: null, sectors: [],
  extra_sectors: [], search_terms: [], exclusions: [], proposed_service: 'Market entry', service_codes: ['IL-01'], instructions: 'Be careful.' };

describe('prompts from search templates', () => {
  it('lists every active template with criteria as a prompt', async () => {
    const db = new FakeDb().table('search_templates', ok([TEMPLATE, { ...TEMPLATE, code: 'NEW', current_version_id: null }]));
    expect(await listPrompts(context(db))).toEqual([{ name: 'search_JP1', title: 'Search JP1 · Japan water',
      description: 'Run one search session of the template JP1 (12 companies) and put the leads in review.', arguments: [] }]);
    expect(db.on('search_templates')[0]?.argsOf('eq')).toEqual(['status', 'active']);
  });

  it('gives the same text as the template page\'s export', async () => {
    const db = new FakeDb().table('search_templates', ok(TEMPLATE)).table('search_template_versions', ok(VERSION))
      .table('offerings', ok([{ code: 'IL-01', name_en: 'Market entry', status: 'ready' }])).table('profiles', ok({ display_name: 'Shir' }));
    const prompt = await getPrompt('search_JP1', context(db));
    const expected = promptMarkdown({ template: { ...TEMPLATE, owner: 'Shir' }, version: 2, criteria: criteriaOf(VERSION), offerings: new Map([['IL-01', 'Market entry']]) });
    expect(prompt.messages).toEqual([{ role: 'user', content: { type: 'text', text: expected } }]);
    expect(expected).toContain('IL-01 – Market entry');
  });

  it('refuses unknown, paused and empty templates', async () => {
    await expect(getPrompt('other', context(new FakeDb()))).rejects.toThrow('There is no prompt other.');
    await expect(getPrompt('search_JP1', context(new FakeDb().table('search_templates', ok({ ...TEMPLATE, status: 'paused' }))))).rejects.toThrow('is paused');
    await expect(getPrompt('search_JP1', context(new FakeDb().table('search_templates', ok({ ...TEMPLATE, current_version_id: null })))))
      .rejects.toThrow('has no criteria yet');
    const ownerless = new FakeDb().table('search_templates', ok({ ...TEMPLATE, owner_id: null })).table('search_template_versions', ok({ ...VERSION, service_codes: [] }));
    expect((await getPrompt('search_JP1', context(ownerless))).messages[0]?.content.text).toContain('owner: none');
    await expect(listPrompts(context(new FakeDb().table('search_templates', refused('permission denied', '42501'))))).rejects.toBeInstanceOf(DbError);
  });
});
