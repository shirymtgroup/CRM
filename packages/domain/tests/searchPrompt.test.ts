import { describe, expect, it } from 'vitest';
import { agentPrompt, promptMarkdown, type SearchCriteria } from '../src/index.ts';

const criteria: SearchCriteria = {
  target_countries: ['Japan'], need_types: ['market_entry_distribution'], extra_needs: ['Water reuse partner'], accept_rule: 'A dated plan to enter Japan',
  false_positives: ['Resellers only'], employees_min: 50, employees_max: null, revenue_min_usd: null, revenue_max_usd: null, revenue_floor_usd: 2000000,
  sectors: [], extra_sectors: [], search_terms: ['desalination'], exclusions: [], proposed_service: 'Market entry', service_codes: ['IL-01', 'GL-09'],
  instructions: '',
};
const template = { code: 'JP1', name: 'Japan water', default_batch: 12, freshness_days: 183, status: 'active', default_deal_model: null, owner: 'Shir' };

describe('search prompt', () => {
  it('names the template, the session size and the order of work', () => {
    const text = agentPrompt(template);
    expect(text).toContain('JP1 ("Japan water")');
    expect(text).toContain('for 12 companies');
    expect(text).toContain('check each candidate');
  });

  it('exports every criterion as Markdown, with offering names where known', () => {
    const markdown = promptMarkdown({ template, version: 3, criteria, offerings: new Map([['IL-01', 'Market entry']]) });
    expect(markdown.split('\n')[0]).toBe('# JP1 · Japan water');
    expect(markdown).toContain('Version 3 · active · owner: Shir · 12 companies per session · sources at most 183 days old · deal model: retainer');
    expect(markdown).toContain(agentPrompt(template));
    expect(markdown).toContain('- market_entry_distribution\n- Water reuse partner');
    expect(markdown).toContain('Preferred employees: 50 to no limit');
    expect(markdown).toContain('Preferred revenue (USD): any');
    expect(markdown).toContain('Revenue floor (USD): 2000000');
    expect(markdown).toContain('Sectors:\nany');
    expect(markdown).toContain('Leave out:\n–');
    expect(markdown).toContain('Instructions:\n–');
    expect(markdown).toContain('- IL-01 – Market entry\n- GL-09');
  });

  it('lists sectors and instructions when there are some', () => {
    const markdown = promptMarkdown({
      template: { ...template, owner: null, default_deal_model: 'commission' }, version: 1,
      criteria: { ...criteria, sectors: ['agri_food'], extra_sectors: ['Aquaculture'], instructions: 'Prefer listed companies.', employees_min: null, employees_max: 500 },
      offerings: new Map(),
    });
    expect(markdown).toContain('owner: none');
    expect(markdown).toContain('deal model: commission');
    expect(markdown).toContain('Sectors:\n- agri_food\n- Aquaculture');
    expect(markdown).toContain('Instructions:\nPrefer listed companies.');
    expect(markdown).toContain('Preferred employees: 0 to 500');
  });
});
