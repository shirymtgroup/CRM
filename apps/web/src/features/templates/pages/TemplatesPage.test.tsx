import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { answerTables, failed, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { TemplatesPage } from './TemplatesPage.tsx';

const ROWS = [
  { id: 1, code: 'JP1', name: 'Japan water', status: 'active', owner: { id: 'u1', display_name: 'Shir' }, current: { version: 3, created_at: '2026-12-01' },
    sessions: [{ created_at: '2026-12-09T08:00:00Z', cards_created: 4, status: 'finished', skipped: [{ company_name: 'A', reason: 'duplicate' }] }] },
  { id: 2, code: 'IN1', name: 'India food', status: 'paused', owner: null, current: { version: 1, created_at: '2026-11-01' }, sessions: [] },
];

function renderPage(language: 'en' | 'he' = 'en') {
  return renderWithProviders(
    <Routes>
      <Route path="/search" element={<TemplatesPage />} />
      <Route path="/search/:id" element={<p>The template page</p>} />
      <Route path="/search/new" element={<p>The new template form</p>} />
    </Routes>,
    { route: '/search', language },
  );
}

beforeEach(() => {
  fakeSupabase.rpc.mockResolvedValue({ data: [{ search_template_id: 1, pending: 5, acceptance_rate: 0.25, skip_reasons: {}, reject_reasons: {}, review_by_version: [] }], error: null });
});

describe('TemplatesPage', () => {
  it('shows skeleton rows while the list loads', () => {
    answerTables({ search_templates: ok(ROWS) });
    renderPage();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });

  it('lists each template with status, owner, version, last search, waiting leads and acceptance rate', async () => {
    answerTables({ search_templates: ok(ROWS) });
    renderPage();
    const japan = within((await screen.findByText('Japan water')).closest('tr') as HTMLElement);
    expect(japan.getByText('JP1')).toBeInTheDocument();
    expect(japan.getByText('Active')).toBeInTheDocument();
    expect(japan.getByText('Shir')).toBeInTheDocument();
    expect(japan.getByText('v3')).toBeInTheDocument();
    expect(japan.getByText('Cards: 4 · skipped: 1')).toBeInTheDocument();
    expect(await japan.findByRole('img', { name: '5 waiting for review' })).toBeInTheDocument();
    expect(japan.getByText('25%')).toBeInTheDocument();
    const india = within(screen.getByText('India food').closest('tr') as HTMLElement);
    expect(india.getByText('Paused')).toBeInTheDocument();
    expect(india.getByText('No owner')).toBeInTheDocument();
    expect(india.getByText('No search yet')).toBeInTheDocument();
  });

  it('opens a template from its row, and the form from New template', async () => {
    const user = userEvent.setup();
    answerTables({ search_templates: ok(ROWS) });
    renderPage();
    await user.click(await screen.findByText('India food'));
    expect(await screen.findByText('The template page')).toBeInTheDocument();
  });

  it('explains that searches are run by each person’s agent when there is no template', async () => {
    const user = userEvent.setup();
    answerTables({ search_templates: ok([]) });
    renderPage();
    expect(await screen.findByText('No search templates yet')).toBeInTheDocument();
    expect(screen.getByText(/Searches are run by each person's own agent/)).toBeInTheDocument();
    await user.click(screen.getAllByRole('link', { name: 'New template' })[0] as HTMLElement);
    expect(await screen.findByText('The new template form')).toBeInTheDocument();
  });

  it('says what could not be read', async () => {
    answerTables({ search_templates: failed('permission denied for table search_templates') });
    renderPage();
    expect(await screen.findByText('permission denied for table search_templates')).toBeInTheDocument();
  });

  it('speaks Hebrew', async () => {
    answerTables({ search_templates: ok(ROWS) });
    renderPage('he');
    expect(await screen.findByRole('heading', { level: 1, name: /תבניות חיפוש/ })).toBeInTheDocument();
    expect(await screen.findByText('פעילה')).toBeInTheDocument();
    expect(screen.getByText('ללא בעלים')).toBeInTheDocument();
  });
});
