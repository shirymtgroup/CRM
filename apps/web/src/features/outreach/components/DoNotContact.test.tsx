import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { answerTables, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { answerRpc, refused, rpcOk } from '@/test/outreachDrafts.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { AddDoNotContactDialog, DoNotContactList, matchesEntry } from './DoNotContact.tsx';

const entry = (extra: Record<string, unknown>) => ({
  id: 1, kind: 'email', value: 'noa@aquapure.example', reason: 'Asked to stop', created_at: '2026-12-01T08:00:00+00:00', created_by: 'u1',
  creator: { display_name: 'Shir' }, company_id: null, category: null, ...extra,
});
const ROWS = [entry({}), entry({ id: 2, kind: 'domain', value: 'galil.example', reason: null, creator: null })];

describe('DoNotContactList', () => {
  it('lists the entries with kind, reason and who added them, and searches them', async () => {
    const user = userEvent.setup();
    answerTables({ exclusions: ok(ROWS) });
    renderWithProviders(<DoNotContactList />);
    await screen.findByText('noa@aquapure.example');
    const table = screen.getByRole('table');
    expect(within(table).getByText('Domain')).toBeInTheDocument();
    expect(within(table).getByText(/^Shir · /)).toBeInTheDocument();
    expect(screen.getByText('2 entries')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Search the list' }), 'galil');
    expect(within(table).queryByText('noa@aquapure.example')).not.toBeInTheDocument();
    await user.clear(screen.getByRole('searchbox', { name: 'Search the list' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search the list' }), 'nothing like it');
    expect(await screen.findByText('Nothing matches the search')).toBeInTheDocument();
  });

  it('removes an entry only after a confirmation', async () => {
    const user = userEvent.setup();
    answerTables({ exclusions: ok(ROWS) });
    answerRpc({ remove_do_not_contact: rpcOk({ id: 1 }) });
    renderWithProviders(<DoNotContactList />);
    await user.click(await screen.findByRole('button', { name: 'Remove noa@aquapure.example' }));
    const dialog = await screen.findByRole('dialog', { name: 'Remove noa@aquapure.example from the list?' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('remove_do_not_contact', { p_id: 1 }));
    expect(await screen.findByText('Removed noa@aquapure.example')).toBeInTheDocument();
  });

  it('says when the list is empty', async () => {
    answerTables({ exclusions: ok([]) });
    renderWithProviders(<DoNotContactList />);
    expect(await screen.findByText('The do-not-contact list is empty')).toBeInTheDocument();
  });

  it('matches value and reason', () => {
    expect(matchesEntry({ kind: 'email', value: 'A@B.com', reason: null }, 'a@b')).toBe(true);
    expect(matchesEntry({ kind: 'email', value: 'x', reason: 'Asked twice' }, 'twice')).toBe(true);
    expect(matchesEntry({ kind: 'email', value: 'x', reason: null }, 'y')).toBe(false);
    expect(matchesEntry({ kind: 'email', value: 'x', reason: null }, '  ')).toBe(true);
  });
});

describe('AddDoNotContactDialog', () => {
  it('needs a value, then adds the entry', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    answerRpc({ add_do_not_contact: rpcOk({ id: 3 }) });
    renderWithProviders(<AddDoNotContactDialog open onClose={vi.fn()} onDone={onDone} />);
    const dialog = screen.getByRole('dialog', { name: 'Add to the do-not-contact list' });
    await user.selectOptions(within(dialog).getByLabelText('Kind'), 'phone');
    expect(within(dialog).getByText(/In international form/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Add an entry' }));
    expect(within(dialog).getByText('Write the address')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Address/), '+972501234567');
    await user.type(within(dialog).getByLabelText('Reason'), 'Asked by phone');
    await user.click(within(dialog).getByRole('button', { name: 'Add an entry' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('add_do_not_contact', { p_kind: 'phone', p_value: '+972501234567', p_reason: 'Asked by phone' }));
    expect(onDone).toHaveBeenCalled();
  });

  it('shows the database refusal', async () => {
    const user = userEvent.setup();
    answerRpc({ add_do_not_contact: refused('This address is already on the do-not-contact list.', '') });
    renderWithProviders(<AddDoNotContactDialog open onClose={vi.fn()} onDone={vi.fn()} />);
    await user.type(screen.getByLabelText(/^Address/), 'a@b.com');
    await user.click(screen.getByRole('button', { name: 'Add an entry' }));
    expect(await screen.findByText('This address is already on the do-not-contact list.')).toBeInTheDocument();
  });
});
