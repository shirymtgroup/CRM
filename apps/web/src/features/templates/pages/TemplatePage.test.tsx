import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { TemplatePage } from './TemplatePage.tsx';

const version = (id: number, number: number, note: string, extra: Record<string, unknown> = {}) => ({
  id, version: number, change_note: note, created_at: '2026-12-01T08:00:00Z', target_countries: ['Japan'], need_types: ['sourcing'], extra_needs: [],
  accept_rule: 'A public distributor search.', false_positives: [], employees_min: 50, employees_max: 500, revenue_min_usd: null, revenue_max_usd: null,
  revenue_floor_usd: null, sectors: ['agri_food'], extra_sectors: [], search_terms: ['desalination'], exclusions: [], proposed_service: 'Market entry',
  service_codes: ['IL-01'], instructions: '', creator: { display_name: 'Shir' }, ...extra,
});
const TEMPLATE = {
  id: 1, code: 'JP1', name: 'Japan water', status: 'active', owner_id: 'u1', owner: { id: 'u1', display_name: 'Shir' }, current_version_id: 22,
  default_batch: 12, freshness_days: 183, default_deal_model: null, created_at: '2026-11-01T08:00:00Z',
  versions: [version(22, 2, 'Added desalination'), version(21, 1, 'Initial version', { search_terms: [] })],
};
const SESSION = {
  id: 5, status: 'finished', created_at: '2026-12-09T08:00:00Z', finished_at: '2026-12-09T08:20:00Z', batch_size: 12, companies_checked: 14, candidates_found: 6,
  cards_created: 3, duplicates: 1, filtered: 2, summary: 'Three good fits.', error: null, via_agent: true, lead_id: null, requester: { display_name: 'Shir' },
  version: { version: 2 }, watch_list: null,
  skipped: [
    { company_name: 'Galil Foods', reason: 'excluded', website: 'galil.example' },
    { company_name: 'Negev Water', reason: 'no_export', detail: 'Sells only at home' },
    { company_name: 'Arava Agro', reason: 'excluded' },
  ],
};
const METRICS = [{ search_template_id: 1, sessions: 4, leads_created: 9, reviewed: 8, accepted: 2, acceptance_rate: 0.25, pending: 3, skip_reasons: { excluded: 5, stale: 1 },
  reject_reasons: {}, review_by_version: [] }];

function answer(template: unknown = TEMPLATE, sessions: unknown[] = [SESSION]) {
  return answerTables({
    search_templates: ok(template), search_sessions: ok(sessions), profiles: ok([{ id: 'u1', display_name: 'Shir' }]),
    offerings: ok([{ code: 'IL-01', name_en: 'Market entry', name_he: 'כניסה לשוק', line: 'IL', sort: 1, status: 'ready' }]),
    leads: ok([{ id: 30, status: 'needs_review', business_need: 'A distributor', company: { id: 7, name: 'Arava' } }]),
  });
}

function renderPage(route = '/search/1', language: 'en' | 'he' = 'en') {
  return renderWithProviders(
    <Routes>
      <Route path="/search/:id" element={<TemplatePage />} />
      <Route path="/review" element={<p>The review queue</p>} />
    </Routes>,
    { route, language },
  );
}

beforeEach(() => {
  fakeSupabase.rpc.mockImplementation((name: string) => Promise.resolve(name === 'research_metrics'
    ? { data: METRICS, error: null }
    : { data: { ...TEMPLATE, status: 'paused' }, error: null }));
});

describe('TemplatePage', () => {
  it('shows a skeleton while the template loads', () => {
    answer();
    const { container } = renderPage();
    expect(container.querySelector('.skeleton')).not.toBeNull();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('says when there is no such template', async () => {
    answer(null);
    renderPage('/search/9');
    expect(await screen.findByRole('heading', { level: 1, name: 'Template not found' })).toBeInTheDocument();
  });

  it('shows the template, its prompt, its figures, criteria, searches, versions and settings', async () => {
    answer();
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'JP1 · Japan water' })).toBeInTheDocument();
    expect(screen.getByText('Ask your Claude to run this template')).toBeInTheDocument();
    expect(screen.getByText(/Run the YMT search template JP1/)).toBeInTheDocument();
    expect(await screen.findByText('2 of 8 reviewed')).toBeInTheDocument();
    expect(screen.getByText('Mostly: On YMT\'s excluded companies')).toBeInTheDocument();
    const what = within(screen.getByRole('region', { name: 'What to look for' }));
    expect(what.getByText('Japan')).toBeInTheDocument();
    expect(what.getByText('Sourcing')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Which companies' })).getByText('Agriculture and food')).toBeInTheDocument();
    expect(await screen.findByText('Cards: 3 · skipped: 3 · v2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Version\s*1\D/ })).toBeInTheDocument();
    expect(screen.getByText('12 companies')).toBeInTheDocument();
  });

  it('copies the prompt for the agent', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    answer();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Copy the prompt' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('JP1'));
    expect(await screen.findByText('Prompt copied. Paste it into your Claude.')).toBeInTheDocument();
  });

  it('pauses the template', async () => {
    const user = userEvent.setup();
    answer();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_search_template_status', { p_template_id: 1, p_status: 'paused' }));
    expect(await screen.findByText('Template paused')).toBeInTheDocument();
  });

  it('saves edited criteria as a new version only with a change note', async () => {
    const user = userEvent.setup();
    answer();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /^Edit How to search/ }));
    const terms = screen.getByLabelText(/Search terms/);
    await user.type(terms, '{Enter}water reuse');
    await user.click(screen.getByRole('button', { name: 'Save as version 3' }));
    expect(screen.getByText('This field is required')).toBeInTheDocument();
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('save_search_template', expect.anything());
    await user.type(screen.getByLabelText(/What changed/), 'Water reuse too');
    await user.click(screen.getByRole('button', { name: 'Save as version 3' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_search_template', expect.objectContaining({
      p_template_id: 1, p_change_note: 'Water reuse too', p_criteria: expect.objectContaining({ search_terms: ['desalination', 'water reuse'] }),
    })));
    expect(await screen.findByText('Saved as version 3')).toBeInTheDocument();
  });

  it('opens a search with what it found and what it skipped, by reason', async () => {
    const user = userEvent.setup();
    answer();
    renderPage();
    await user.click(await screen.findByText('Cards: 3 · skipped: 3 · v2'));
    const panel = within(await screen.findByRole('complementary', { name: /^Search of/ }));
    expect(panel.getByText('Three good fits.')).toBeInTheDocument();
    expect(await panel.findByText('Arava')).toBeInTheDocument();
    expect(panel.getByText('On YMT\'s excluded companies · 2')).toBeInTheDocument();
    expect(panel.getByText('No proven export · 1')).toBeInTheDocument();
    expect(panel.getByText('Sells only at home')).toBeInTheDocument();
  });

  it('explains that searches are run by the owner’s agent when there are none', async () => {
    answer(TEMPLATE, []);
    renderPage();
    expect(await screen.findByText(/No searches yet. Searches are run by the owner's own agent/)).toBeInTheDocument();
  });

  it('asks for an owner before a paused template can be resumed', async () => {
    answer({ ...TEMPLATE, status: 'paused', owner_id: null, owner: null });
    renderPage();
    expect(await screen.findByText('This template is paused')).toBeInTheDocument();
    expect(screen.getByText('Choose an owner in the settings, then resume it.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Resume' })[0]).toHaveAttribute('aria-disabled', 'true');
  });

  it('speaks Hebrew', async () => {
    answer();
    renderPage('/search/1', 'he');
    expect(await screen.findByText('בקשו מה-Claude שלכם להריץ את התבנית')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'מה לחפש' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'העתקת ההנחיה' })).toBeInTheDocument();
  });
});
