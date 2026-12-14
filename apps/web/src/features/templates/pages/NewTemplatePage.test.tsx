import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { NewTemplatePage } from './NewTemplatePage.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

function renderPage(language: 'en' | 'he' = 'en') {
  return renderWithProviders(
    <Routes>
      <Route path="/search/new" element={<NewTemplatePage />} />
      <Route path="/search/:id" element={<p>The template page</p>} />
    </Routes>,
    { route: '/search/new', language },
  );
}

beforeEach(() => {
  answerTables({
    profiles: ok([{ id: 'u1', display_name: 'Shir' }, { id: 'u2', display_name: 'Dana' }]),
    offerings: ok([{ code: 'IL-01', name_en: 'Market entry', name_he: 'כניסה לשוק', line: 'IL', sort: 1, status: 'ready' }]),
  });
});

describe('NewTemplatePage', () => {
  it('says what is missing before anything is sent', async () => {
    const user = userEvent.setup({ delay: null });
    renderPage();
    await user.type(await screen.findByLabelText(/^Code/), 'j-1');
    await user.click(screen.getByRole('button', { name: 'Create template' }));
    expect(screen.getByText('2 to 12 capital letters or digits.')).toBeInTheDocument();
    expect(screen.getByText('Choose at least one need, or write your own.')).toBeInTheDocument();
    expect(screen.getAllByText('This field is required').length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText(/Fix the fields marked in red first/)).toBeInTheDocument();
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
  });

  it('checks the numbers like the database does', async () => {
    const user = userEvent.setup({ delay: null });
    renderPage();
    await user.type(await screen.findByLabelText(/Employees, at least/), '500');
    await user.type(screen.getByLabelText(/Employees, at most/), '50');
    const batch = screen.getByLabelText(/Companies per search/);
    await user.clear(batch);
    await user.type(batch, '30');
    await user.click(screen.getByRole('button', { name: 'Create template' }));
    expect(screen.getByText('The minimum is above the maximum.')).toBeInTheDocument();
    expect(screen.getByText('Between 10 and 20.')).toBeInTheDocument();
  });

  it('creates the template with its criteria and opens it', async () => {
    const user = userEvent.setup({ delay: null });
    fakeSupabase.rpc.mockResolvedValue({ data: { id: 9, code: 'JP2' }, error: null });
    renderPage();
    await user.type(await screen.findByLabelText(/^Code/), 'jp2');
    await user.type(screen.getByLabelText(/^Name/), 'Japan water');
    await user.type(screen.getByLabelText(/Target countries/), 'Japan');
    await user.click(screen.getByRole('checkbox', { name: 'Sourcing' }));
    await user.type(screen.getByLabelText(/When to accept/), 'A public distributor search.');
    await user.type(screen.getByLabelText(/What YMT proposes/), 'Market entry');
    await user.click(screen.getByRole('checkbox', { name: /IL-01/ }));
    await user.click(screen.getByRole('button', { name: 'Create template' }));
    expect(await screen.findByText('The template page')).toBeInTheDocument();
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('save_search_template', expect.objectContaining({
      p_template_id: null,
      p_template: { code: 'JP2', name: 'Japan water', owner_id: 'u1', default_batch: 10, freshness_days: 183, default_deal_model: null },
      p_criteria: expect.objectContaining({ target_countries: ['Japan'], need_types: ['sourcing'], service_codes: ['IL-01'], proposed_service: 'Market entry' }),
    }));
  }, 20_000); // a long form typed key by key: slow when the whole suite runs at once

  it('shows the reason the database gives', async () => {
    const user = userEvent.setup({ delay: null });
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Search template JP2 already exists.' } });
    renderPage();
    await user.type(await screen.findByLabelText(/^Code/), 'JP2');
    await user.type(screen.getByLabelText(/^Name/), 'Japan');
    await user.type(screen.getByLabelText(/Target countries/), 'Japan');
    await user.type(screen.getByLabelText(/Other needs/), 'Cold storage partner');
    await user.type(screen.getByLabelText(/When to accept/), 'Rule');
    await user.type(screen.getByLabelText(/What YMT proposes/), 'Offer');
    await user.click(screen.getByRole('button', { name: 'Create template' }));
    expect(await screen.findByText('Search template JP2 already exists.')).toBeInTheDocument();
  }, 20_000);

  it('speaks Hebrew', async () => {
    renderPage('he');
    expect(await screen.findByRole('heading', { level: 1, name: 'תבנית חדשה' })).toBeInTheDocument();
    expect(screen.getByText('מה לחפש')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'יצירת תבנית' })).toBeInTheDocument();
  });
});
