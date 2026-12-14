import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { answerTables, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { WatchListPage, excludedIds } from './WatchListPage.tsx';

const entry = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, name_key: name.toLowerCase(), website: null, domain: null, country: 'Israel', notes: null, card_data: null, checks: {}, created_at: '2026-12-01T08:00:00Z',
  lead: null, ...extra,
});
const ENTRIES = [
  entry(1, 'Arava Water', { website: 'https://arava.co.il', domain: 'arava.co.il', checks: { 4: { at: '2026-12-05T08:00:00Z', session_id: 9 } } }),
  entry(2, 'Galil Foods', { lead: { id: 30, status: 'needs_review' } }),
  entry(3, 'Negev Labs', { domain: 'negev.example' }),
];
const LIST = { id: 3, name: 'Agritech expo', source_url: 'https://expo.example/list', source_note: 'Booth list', created_at: '2026-12-01T08:00:00Z', creator: { display_name: 'Shir' } };

function answer(list: unknown = LIST) {
  return answerTables({
    watch_lists: ok(list), watch_list_entries: ok(ENTRIES), exclusions: ok([{ name_key: 'x', domain: 'negev.example' }]),
    search_templates: ok([{ id: 4, code: 'JP1', name: 'Japan', status: 'active', owner: null, current: null, sessions: [] }]),
  });
}

function renderPage(route = '/lists/watch/3', language: 'en' | 'he' = 'en') {
  return renderWithProviders(
    <Routes>
      <Route path="/lists/watch/:id" element={<WatchListPage />} />
      <Route path="/lists" element={<p>The lists</p>} />
    </Routes>,
    { route, language },
  );
}

describe('WatchListPage', () => {
  it('says when there is no such list', async () => {
    answer(null);
    renderPage('/lists/watch/99');
    expect(await screen.findByRole('heading', { level: 1, name: 'Watch list not found' })).toBeInTheDocument();
  });

  it('shows the companies with what was checked, which became leads and which are excluded', async () => {
    answer();
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Agritech expo' })).toBeInTheDocument();
    expect(screen.getByText('Companies: 3 · checked: 1 · leads: 1')).toBeInTheDocument();
    expect(within(screen.getByText('Galil Foods').closest('tr') as HTMLElement).getByText('To review')).toBeInTheDocument();
    expect(await within(screen.getByText('Negev Labs').closest('tr') as HTMLElement).findByText('Excluded')).toBeInTheDocument();
    expect(within(screen.getByText('Negev Labs').closest('tr') as HTMLElement).getByText('Not checked')).toBeInTheDocument();
  });

  it('filters by what happened to each company and by search', async () => {
    const user = userEvent.setup();
    answer();
    renderPage();
    await screen.findByText('Arava Water');
    await user.click(screen.getByRole('radio', { name: /Has a lead/ }));
    expect(screen.queryByText('Arava Water')).not.toBeInTheDocument();
    expect(screen.getByText('Galil Foods')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /All/ }));
    await user.type(screen.getByRole('searchbox', { name: 'Search the list' }), 'arava');
    expect(screen.queryByText('Galil Foods')).not.toBeInTheDocument();
  });

  it('sends chosen companies to Review with a template and tells what happened', async () => {
    const user = userEvent.setup();
    answer();
    fakeSupabase.rpc.mockResolvedValue({ data: { created: [{ entry_id: 1, lead_id: 40 }], existing: [], skipped: [{ entry_id: 3, name: 'Negev Labs', reason: 'Excluded' }] }, error: null });
    renderPage();
    await user.click(await screen.findByRole('checkbox', { name: 'Choose Arava Water' }));
    await user.click(screen.getByRole('checkbox', { name: 'Choose Negev Labs' }));
    expect(screen.getByText('2 chosen')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send to Review' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.selectOptions(dialog.getByLabelText(/Search template/), '4');
    await user.click(dialog.getByRole('button', { name: 'Send 2 to Review' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('send_watch_list_entries_to_review', { p_watch_list_id: 3, p_entry_ids: [1, 3], p_template_id: 4 }));
    expect(await screen.findByText('New leads: 1 · already leads: 0 · not sent: 1')).toBeInTheDocument();
  });

  it('excludes chosen companies after asking', async () => {
    const user = userEvent.setup();
    answer();
    fakeSupabase.rpc.mockResolvedValue({ data: { id: 1 }, error: null });
    renderPage();
    await user.click(await screen.findByRole('checkbox', { name: 'Choose Arava Water' }));
    await user.click(screen.getByRole('button', { name: 'Exclude…' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Exclude…' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('exclude_company', {
      p_name: 'Arava Water', p_website: 'https://arava.co.il', p_reason: 'From the watch list Agritech expo',
    }));
    expect(await screen.findByText('Excluded: 1')).toBeInTheDocument();
  });

  it('deletes the list after asking', async () => {
    const user = userEvent.setup();
    const { watch_lists: lists } = answer();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Delete list' }));
    expect(await screen.findByText('Its 3 companies leave with it. Leads already made from it stay.')).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete list' }));
    expect(await screen.findByText('The lists')).toBeInTheDocument();
    expect(lists.some((query) => query.calls.some((call) => call[0] === 'delete'))).toBe(true);
  });

  it('marks companies excluded by name or website', () => {
    const entries = ENTRIES.map((item) => ({ ...item, card_data: null, checks: {} }));
    expect(excludedIds(entries, [{ name_key: 'galil foods', domain: null }, { name_key: null, domain: 'negev.example' }])).toEqual(new Set([2, 3]));
  });

  it('speaks Hebrew', async () => {
    answer();
    renderPage('/lists/watch/3', 'he');
    expect(await screen.findByRole('button', { name: 'הוספת חברות' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'חיפוש ברשימה' })).toBeInTheDocument();
  });
});
