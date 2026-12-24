// The quick search on its own: what it finds, what it says while and after looking, and the records opened lately.

import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { rememberRecord } from '@/features/search/index.ts';
import { answerTables, failed, ok, type FakeAnswer } from '@/test/fakeQuery.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { CommandPalette } from './CommandPalette.tsx';

type Table = 'companies' | 'contacts' | 'leads';
const answers = (changes: Partial<Record<Table, FakeAnswer>> = {}) => answerTables<Table>({ companies: ok([]), contacts: ok([]), leads: ok([]), ...changes });
const GALIL = { id: 3, name: 'Galil Food', industry: 'Food', country: 'Israel', accepted_leads: [{ id: 21, status: 'open', business_need: 'A distributor', target_country: 'Japan' }] };

function Address() {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
}

function renderPalette(personId: string | null = 'u1') {
  const onClose = vi.fn();
  renderWithProviders(<><CommandPalette open onClose={onClose} personId={personId} /><Address /></>, { route: '/today' });
  return { onClose, input: screen.getByRole('combobox') };
}
const options = () => screen.queryAllByRole('option').map((option) => option.textContent);

describe('CommandPalette', () => {
  it('starts with the records the person opened lately, then the screens', () => {
    rememberRecord('u1', { kind: 'company', id: 7, title: 'AquaPure', detail: 'Water', to: '/companies/7' });
    renderPalette();
    expect(screen.getByText('Recent')).toBeInTheDocument();
    expect(options().slice(0, 2)).toEqual(['AquaPureWater', 'TodayGT']);
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('AquaPure');
  });

  it('finds records while typing and opens the one chosen', async () => {
    const { companies } = answers({ companies: ok([GALIL]) });
    const { onClose, input } = renderPalette();
    await userEvent.type(input, 'galil');
    expect(await screen.findByRole('option', { name: /^Galil Food/ })).toBeInTheDocument();
    expect(screen.getByText('Companies', { selector: '[role=presentation]' })).toBeInTheDocument();
    expect(options()).toEqual(['Galil FoodFood · Israel', 'A distributorGalil Food · Japan']);
    // The database is asked for the whole word (names that begin with it, and all that hold it), not once per letter.
    expect(companies).toHaveLength(2);
    expect(companies[0]?.calls).toContainEqual(['ilike', 'name', 'galil%']);
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.getByTestId('address')).toHaveTextContent('/leads/21');
  });

  it('keeps matching screens above the records', async () => {
    answers({ companies: ok([{ ...GALIL, name: 'Meeting Point', accepted_leads: [] }]) });
    const { input } = renderPalette();
    await userEvent.type(input, 'meet');
    await screen.findByRole('option', { name: /Meeting Point/ });
    expect(options()).toEqual(['Meetings', 'Schedule a meeting', 'Meeting PointFood · Israel']);
  });

  it('offers to add a company that is not there', async () => {
    answers();
    const { input } = renderPalette();
    await userEvent.type(input, 'New & Co');
    expect(await screen.findByText('Nothing found for “New & Co”')).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('address')).toHaveTextContent('/companies?new=1&name=New+%26+Co');
  });

  it('says when the search fails, and still offers the screens that match', async () => {
    answers({ leads: failed('permission denied') });
    const { input } = renderPalette();
    await userEvent.type(input, 'repo');
    expect(await screen.findByText('The search did not work: permission denied')).toBeInTheDocument();
    expect(options()).toEqual(['Reports']);
  });

  it('one letter searches the screens only', async () => {
    const { companies } = answers();
    const { input } = renderPalette();
    await userEvent.type(input, 'z');
    expect(await screen.findByText('No results')).toBeInTheDocument();
    expect(companies).toHaveLength(0);
  });
});
