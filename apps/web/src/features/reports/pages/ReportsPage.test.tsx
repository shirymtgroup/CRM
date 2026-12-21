import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { answerTables, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { ReportsPage } from './ReportsPage.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'person-1', email: 'shir@example.com', display_name: 'Shir' }) }));

const metric = (extra: Record<string, unknown>) => ({
  search_template_id: 1, code: 'JP1', name: 'Japan water', owner_id: null, sessions: 3, companies_checked: 40, candidates_found: 12, leads_created: 9, duplicates: 2,
  filtered: 1, skip_reasons: { excluded: 4, stale: 1 }, reviewed: 8, accepted: 2, rejected: 5, verify: 1, deferred: 0, acceptance_rate: 0.25, wrong_market: 3,
  reject_reasons: { wrong_market: 3, other: 2 }, avg_review_seconds: 42, median_review_seconds: 30, review_by_version: [{ version: 2, reviewed: 8, avg_review_seconds: 42 }],
  pending: 4, contacts_decided: 6, contacts_wrong: 1, ...extra,
});
const ROWS = [metric({}), metric({ search_template_id: null, code: null, name: null, reviewed: 2, accepted: 2, duplicates: 0, pending: 1, skip_reasons: {} })];

function renderPage(route = '/reports?tab=research', language: 'en' | 'he' = 'en') {
  return renderWithProviders(
    <Routes>
      <Route path="/reports" element={<ReportsPage />} />
      <Route path="/search/:id" element={<p>The template page</p>} />
    </Routes>,
    { route, language },
  );
}

describe('ReportsPage', () => {
  it('shows skeleton rows while the figures load', () => {
    fakeSupabase.rpc.mockReturnValue(new Promise(() => undefined));
    renderPage();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });

  it('shows the totals and one row per template for this month', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: ROWS, error: null });
    renderPage();
    const japan = within((await screen.findByText('Japan water')).closest('tr') as HTMLElement);
    expect(japan.getByText('25%')).toBeInTheDocument();
    expect(japan.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('Without a template')).toBeInTheDocument();
    expect(screen.getByText('4 of 10 accepted')).toBeInTheDocument();
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('research_metrics', { p_from: expect.stringMatching(/-01$/), p_to: expect.any(String) });
  });

  it('opens a template’s breakdown of reject and skip reasons', async () => {
    const user = userEvent.setup();
    fakeSupabase.rpc.mockResolvedValue({ data: ROWS, error: null });
    renderPage();
    await user.click(await screen.findByText('Japan water'));
    const panel = within(await screen.findByRole('complementary', { name: 'JP1 · Japan water' }));
    expect(panel.getByText('Why leads were rejected')).toBeInTheDocument();
    expect(panel.getByRole('progressbar', { name: 'Wrong market' })).toBeInTheDocument();
    expect(panel.getByRole('progressbar', { name: 'On YMT\'s excluded companies' })).toBeInTheDocument();
    expect(panel.getByText('Reviewed: 8 · average 42 s')).toBeInTheDocument();
  });

  it('asks the database for another period, and checks typed dates', async () => {
    const user = userEvent.setup();
    fakeSupabase.rpc.mockResolvedValue({ data: [], error: null });
    renderPage();
    expect(await screen.findByText('Nothing in this period')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show this year' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('research_metrics', { p_from: expect.stringMatching(/-01-01$/), p_to: expect.any(String) }));
    await user.click(screen.getByRole('radio', { name: 'Dates…' }));
    const from = screen.getByLabelText('From');
    await user.clear(from);
    await user.type(from, '2026-12-31');
    const to = screen.getByLabelText('To');
    await user.clear(to);
    await user.type(to, '2026-12-01');
    expect(screen.getByText('The first date is after the second.')).toBeInTheDocument();
  });

  it('shows the reason the figures could not be read', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'permission denied for function research_metrics' } });
    renderPage();
    expect(await screen.findByText('permission denied for function research_metrics')).toBeInTheDocument();
  });

  it('opens on the pipeline', async () => {
    answerTables({ leads: ok([]), settings: ok([]) });
    renderPage('/reports');
    expect(screen.getByRole('tab', { name: 'Pipeline' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('No leads in the flow yet')).toBeInTheDocument();
  });

  it('shows the outreach report on its tab', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: [], error: null });
    renderPage('/reports?tab=outreach');
    expect(await screen.findByText('Companies written to')).toBeInTheDocument();
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('outreach_report', expect.objectContaining({ p_from: expect.any(String) }));
  });

  it('speaks Hebrew', async () => {
    fakeSupabase.rpc.mockResolvedValue({ data: ROWS, error: null });
    renderPage('/reports?tab=research', 'he');
    expect(await screen.findByRole('tab', { name: 'מחקר' })).toBeInTheDocument();
    expect(await screen.findByText('ללא תבנית')).toBeInTheDocument();
    expect(screen.getByText('לידים שנסקרו')).toBeInTheDocument();
  });
});
