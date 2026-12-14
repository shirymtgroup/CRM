import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { ListsPage } from './ListsPage.tsx';

const LISTS = [{ id: 3, name: 'Agritech expo', source_url: null, source_note: 'Booth list', created_at: '2026-12-01T08:00:00Z', creator: { display_name: 'Shir' },
  entries: [{ count: 40 }], checked: [{ count: 12 }], found: [{ count: 3 }] }];
const EXCLUDED = [
  { id: 1, kind: 'company', name: 'Galil Foods', domain: 'galil.example', category: 'Client', reason: 'Existing client', created_at: '2026-11-01T08:00:00Z', creator: null },
  { id: 2, kind: 'company', name: 'Negev Water', domain: null, category: null, reason: null, created_at: '2026-11-02T08:00:00Z', creator: null },
];
const SHEPHA = [{ id: 9, kind: 'shepha', name: 'Carmel Labs', domain: 'carmel.example', registry_number: '51-123', reason: null, created_at: '2026-10-01T08:00:00Z', creator: null }];

function renderPage(route = '/lists', language: 'en' | 'he' = 'en') {
  return renderWithProviders(
    <Routes>
      <Route path="/lists" element={<ListsPage />} />
      <Route path="/lists/watch/:id" element={<p>The watch list page</p>} />
    </Routes>,
    { route, language },
  );
}

const csvFile = (text: string, name = 'expo.csv') => new File([text], name, { type: 'text/csv' });

describe('ListsPage – watch lists', () => {
  it('lists the watch lists with their counts and opens one', async () => {
    const user = userEvent.setup();
    answerTables({ watch_lists: ok(LISTS) });
    renderPage();
    const row = within((await screen.findByText('Agritech expo')).closest('tr') as HTMLElement);
    expect(row.getByText('Booth list')).toBeInTheDocument();
    expect(row.getByText('40')).toBeInTheDocument();
    expect(row.getByText('12')).toBeInTheDocument();
    await user.click(row.getByText('Agritech expo'));
    expect(await screen.findByText('The watch list page')).toBeInTheDocument();
  });

  it('explains watch lists when there is none', async () => {
    answerTables({ watch_lists: ok([]) });
    renderPage();
    expect(await screen.findByText('No watch lists yet')).toBeInTheDocument();
  });

  it('makes a list from a CSV file, guessing the columns and leaving out bad rows', async () => {
    const user = userEvent.setup();
    answerTables({ watch_lists: ok([]) });
    fakeSupabase.rpc.mockResolvedValue({ data: { watch_list_id: 7, added: 2, skipped: 0 }, error: null });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'New watch list' }));
    await user.upload(screen.getByLabelText(/^CSV file/), csvFile('Company Name,Website,Country\nArava Water,arava.co.il,Israel\nBad,not a site,\nNegev Foods,,Israel\n'));
    expect(await screen.findByText('Ready to import: 2 companies.')).toBeInTheDocument();
    expect(screen.getByText('Rows that will not be imported: 1')).toBeInTheDocument();
    expect(screen.getByText(/Line 3: "not a site" is not a web address/)).toBeInTheDocument();
    expect(screen.getByLabelText(/List name/)).toHaveValue('expo');
    await user.click(screen.getByRole('button', { name: 'Create the list (2)' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('import_watch_list', {
      p_name: 'expo', p_source_url: null, p_source_note: null,
      p_rows: [
        { name: 'Arava Water', website: 'arava.co.il', country: 'Israel', notes: null, card_data: null },
        { name: 'Negev Foods', website: null, country: 'Israel', notes: null, card_data: null },
      ],
    }));
    expect(await screen.findByText('The watch list page')).toBeInTheDocument();
  });

  it('asks for a file and a web source address before importing', async () => {
    const user = userEvent.setup();
    answerTables({ watch_lists: ok([]) });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'New watch list' }));
    await user.type(screen.getByLabelText(/Source address/), 'expo list');
    await user.click(screen.getByRole('button', { name: 'Create the list (0)' }));
    expect(screen.getByText('A web address starting with http:// or https://.')).toBeInTheDocument();
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
  });
});

describe('ListsPage – excluded companies', () => {
  it('lists them, searches them and removes one after asking', async () => {
    const user = userEvent.setup();
    answerTables({ exclusions: ok(EXCLUDED) });
    fakeSupabase.rpc.mockResolvedValue({ data: EXCLUDED[1], error: null });
    renderPage('/lists?tab=excluded');
    expect(await screen.findByText('Galil Foods')).toBeInTheDocument();
    expect(screen.getByText('Existing client')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Search excluded companies' }), 'negev');
    expect(screen.queryByText('Galil Foods')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove Negev Water from the excluded list' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('remove_exclusion', { p_id: 2 }));
    expect(await screen.findByText('Negev Water is no longer excluded')).toBeInTheDocument();
  });

  it('adds a company, checking its website first', async () => {
    const user = userEvent.setup();
    answerTables({ exclusions: ok(EXCLUDED) });
    fakeSupabase.rpc.mockResolvedValue({ data: { id: 5 }, error: null });
    renderPage('/lists?tab=excluded');
    await user.click(await screen.findByRole('button', { name: 'Exclude a company' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText(/Website/), 'no site');
    await user.click(dialog.getByRole('button', { name: 'Exclude a company' }));
    expect(dialog.getByText('This field is required')).toBeInTheDocument();
    expect(dialog.getByText('This is not a web address.')).toBeInTheDocument();
    await user.type(dialog.getByLabelText(/Company/), 'Arava Water');
    await user.clear(dialog.getByLabelText(/Website/));
    await user.type(dialog.getByLabelText(/Category/), 'Partner');
    await user.click(dialog.getByRole('button', { name: 'Exclude a company' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('exclude_company', { p_name: 'Arava Water', p_category: 'Partner' }));
  });

  it('says what could not be read', async () => {
    answerTables({ exclusions: failed('permission denied for table exclusions') });
    renderPage('/lists?tab=excluded');
    expect(await screen.findByText('permission denied for table exclusions')).toBeInTheDocument();
  });
});

describe('ListsPage – SHEPHA and do-not-contact', () => {
  it('lists SHEPHA’s companies and replaces the list from a file after a warning', async () => {
    const user = userEvent.setup();
    answerTables({ exclusions: ok(SHEPHA) });
    fakeSupabase.rpc.mockResolvedValue({ data: 2, error: null });
    renderPage('/lists?tab=shepha');
    expect(await screen.findByText('Carmel Labs')).toBeInTheDocument();
    expect(screen.getByText('51-123')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Replace from a CSV file' }));
    expect(await screen.findByText(/The 1 companies on the list now are removed/)).toBeInTheDocument();
    await user.upload(screen.getByLabelText(/^CSV file/), csvFile('Name,Registry number\nA Ltd,1\nB Ltd,2\n', 'shepha.csv'));
    await user.click(await screen.findByRole('button', { name: 'Replace the list (2)' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('replace_shepha_list', {
      p_rows: [{ name: 'A Ltd', website: null, registry_number: '1', note: null }, { name: 'B Ltd', website: null, registry_number: '2', note: null }],
    }));
    expect(await screen.findByText('SHEPHA list replaced: 2 companies')).toBeInTheDocument();
  });

  it('shows the do-not-contact list with its add button', async () => {
    answerTables({ exclusions: ok([{ id: 1, kind: 'email', value: 'noa@aquapure.example', reason: null, created_at: '2026-12-01T08:00:00+00:00', creator: null }]) });
    renderPage('/lists?tab=contact');
    expect(await screen.findByText('noa@aquapure.example')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add an entry' }));
    expect(screen.getByRole('dialog', { name: 'Add to the do-not-contact list' })).toBeInTheDocument();
  });

  it('speaks Hebrew', async () => {
    answerTables({ watch_lists: ok(LISTS) });
    renderPage('/lists', 'he');
    expect(await screen.findByRole('tab', { name: 'רשימות מעקב' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'רשימת מעקב חדשה' })).toBeInTheDocument();
    expect(await screen.findByText('Agritech expo')).toBeInTheDocument();
  });
});
