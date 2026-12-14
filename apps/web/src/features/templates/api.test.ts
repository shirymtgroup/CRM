import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import {
  createTemplate, saveCriteriaVersion, sessionLeadsQuery, setTemplateStatus, skippedOf, templateDetailQuery, templateSessionsQuery, templatesListQuery,
  updateTemplateSettings,
} from './api.ts';
import { EMPTY_CRITERIA } from './criteria.ts';
import { agentPrompt, promptMarkdown } from './prompt.ts';

const VERSION = {
  id: 21, version: 2, change_note: 'Narrower', created_at: '2026-12-01T08:00:00+00:00', target_countries: ['Japan'], need_types: ['sourcing'], extra_needs: [],
  accept_rule: 'Rule', false_positives: [], employees_min: null, employees_max: null, revenue_min_usd: null, revenue_max_usd: null, revenue_floor_usd: null,
  sectors: [], extra_sectors: [], search_terms: [], exclusions: [], proposed_service: 'Offer', service_codes: [], instructions: '', creator: { display_name: 'Shir' },
};

describe('templatesListQuery', () => {
  it('reads each template with its owner, current version and latest search', async () => {
    const { search_templates: queries } = answerTables({
      search_templates: ok([{
        id: 1, code: 'JP1', name: 'Japan water', status: 'active', owner: { id: 'u1', display_name: 'Shir' }, current: { version: 2, created_at: '2026-12-01' },
        sessions: [{ created_at: '2026-12-09', cards_created: 4, status: 'finished', skipped: [{ company_name: 'A', reason: 'duplicate' }, { bad: true }] }],
      }, { id: 2, code: 'IN1', name: 'India', status: 'paused', owner: null, current: null, sessions: [] }]),
    });
    const options = templatesListQuery();
    expect(options.queryKey).toEqual(['search_templates', 'list']);
    await expect(runQuery(options)).resolves.toEqual([
      { id: 1, code: 'JP1', name: 'Japan water', status: 'active', owner: { id: 'u1', display_name: 'Shir' }, version: 2, version_at: '2026-12-01',
        last_session: { created_at: '2026-12-09', cards_created: 4, skipped: 1, status: 'finished' } },
      { id: 2, code: 'IN1', name: 'India', status: 'paused', owner: null, version: null, version_at: null, last_session: null },
    ]);
    expect(queries[0]?.calls).toContainEqual(['limit', 1, { referencedTable: 'sessions' }]);
    expect(queries[0]?.calls).toContainEqual(['order', 'code']);
  });

  it('throws what Supabase reports', async () => {
    answerTables({ search_templates: failed('permission denied') });
    await expect(runQuery(templatesListQuery())).rejects.toThrow('permission denied');
  });
});

describe('templateDetailQuery', () => {
  it('reads the template with its versions as criteria, newest first', async () => {
    const { search_templates: queries } = answerTables({
      search_templates: ok({ id: 1, code: 'JP1', name: 'Japan', owner: null, current_version_id: 21, versions: [VERSION] }),
    });
    const detail = await runQuery(templateDetailQuery(1));
    expect(detail?.versions).toEqual([{
      id: 21, version: 2, change_note: 'Narrower', created_at: '2026-12-01T08:00:00+00:00', creator: 'Shir',
      criteria: { ...EMPTY_CRITERIA, target_countries: ['Japan'], need_types: ['sourcing'], accept_rule: 'Rule', proposed_service: 'Offer' },
    }]);
    expect(queries[0]?.calls).toContainEqual(['order', 'version', { referencedTable: 'versions', ascending: false }]);
  });

  it('is null for a template that does not exist', async () => {
    answerTables({ search_templates: ok(null) });
    await expect(runQuery(templateDetailQuery(9))).resolves.toBeNull();
  });
});

describe('sessions', () => {
  it('reads the latest sessions with who ran them, the version and the skipped companies', async () => {
    const { search_sessions: queries } = answerTables({
      search_sessions: ok([{ id: 5, status: 'finished', requester: { display_name: 'Shir' }, version: { version: 2 }, watch_list: null,
        skipped: [{ company_name: 'Galil', reason: 'excluded', website: '', via_agent: true }] }]),
    });
    const [session] = await runQuery(templateSessionsQuery(1));
    expect(session).toMatchObject({ id: 5, requester: 'Shir', version: 2, skipped: [{ company_name: 'Galil', reason: 'excluded', website: null, via_agent: true }] });
    expect(queries[0]?.calls).toContainEqual(['eq', 'search_template_id', 1]);
    expect(queries[0]?.calls).toContainEqual(['limit', 30]);
  });

  it('reads the leads one session found', async () => {
    const { leads } = answerTables({ leads: ok([{ id: 3, status: 'needs_review', business_need: 'x', company: { id: 7, name: 'Arava' } }]) });
    expect(await runQuery(sessionLeadsQuery(5))).toHaveLength(1);
    expect(leads[0]?.calls).toContainEqual(['eq', 'search_session_id', 5]);
  });

  it('leaves out stored skips without a name or reason', () => {
    expect(skippedOf(null)).toEqual([]);
    expect(skippedOf([{ company_name: 'A' }, 'x'])).toEqual([]);
  });
});

describe('writes', () => {
  const criteria = { ...EMPTY_CRITERIA, target_countries: ['Japan'] };

  it('creates a template with version 1 through the database', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: { id: 4, code: 'JP2' }, error: null });
    await createTemplate({ code: ' jp2 ', name: ' Japan 2 ', owner_id: 'u1', default_batch: 10, freshness_days: 183, default_deal_model: null }, criteria);
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_search_template', {
      p_template_id: null,
      p_template: { code: 'JP2', name: 'Japan 2', owner_id: 'u1', default_batch: 10, freshness_days: 183, default_deal_model: null },
      p_criteria: criteria,
    });
  });

  it('saves settings, a new version with its note, and the status', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: { id: 4 }, error: null });
    await updateTemplateSettings(4, { name: 'New' });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('save_search_template', { p_template_id: 4, p_template: { name: 'New' } });
    await saveCriteriaVersion(4, criteria, ' Wider net ');
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('save_search_template', { p_template_id: 4, p_template: {}, p_criteria: criteria, p_change_note: 'Wider net' });
    await setTemplateStatus(4, 'active');
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('set_search_template_status', { p_template_id: 4, p_status: 'active' });
  });

  it('throws the reason the database gives', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Search template JP1 already exists.' } });
    await expect(createTemplate({ code: 'JP1', name: 'x', owner_id: null, default_batch: 10, freshness_days: 7, default_deal_model: null }, criteria))
      .rejects.toThrow('Search template JP1 already exists.');
  });
});

describe('prompt', () => {
  it('names the template for the agent and exports the criteria as Markdown', () => {
    const template = { code: 'JP1', name: 'Japan water', default_batch: 12, freshness_days: 183, owner: 'Shir', status: 'active', default_deal_model: null };
    expect(agentPrompt(template)).toContain('JP1');
    const markdown = promptMarkdown({ template, version: 2, criteria: { ...criteria(), search_terms: ['desalination'] }, offerings: new Map([['IL-01', 'Market entry']]) });
    expect(markdown).toContain('JP1');
    expect(markdown).toContain('desalination');
  });
});

function criteria() {
  return { ...EMPTY_CRITERIA, target_countries: ['Japan'], service_codes: ['IL-01'] };
}
