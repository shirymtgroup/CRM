import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok } from '@/test/fakeQuery.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { CompaniesPage } from './CompaniesPage.tsx';

const row = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, industry: 'Water', country: 'Israel', website: null, employees_min: 120, employees_max: 120, revenue_usd_min: null, revenue_usd_max: null,
  is_client: false, origin: 'manual', updated_at: '2026-12-01T08:00:00+00:00', verified_contacts: [{ count: 0 }], accepted_leads: [], people: [],
  open_leads: [], markets: {}, ...extra,
});
const ROWS = [
  row(1, 'AquaPure Systems', {
    accepted_leads: [{ id: 4 }], people: [{ id: 5, full_name: 'Noa Levi' }],
    open_leads: [{ expected_value_usd: 45000, last_activity_at: '2026-12-05T08:00:00+00:00' }],
    markets: { india: { status: 'exploring', fit: 'fit' }, japan: { status: 'unknown', fit: 'possible' } },
  }),
  row(2, 'Galil Foods', { industry: 'Food', is_client: true, employees_min: 10, employees_max: 15 }),
];

function renderPage(language: 'en' | 'he' = 'en') {
  return renderWithProviders(
    <Routes>
      <Route path="/companies" element={<CompaniesPage />} />
      <Route path="/companies/:id" element={<p>The company page</p>} />
    </Routes>,
    { route: '/companies', language },
  );
}

describe('CompaniesPage', () => {
  it('shows skeleton rows while the list loads', () => {
    answerTables({ companies: ok(ROWS) });
    renderPage();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });

  it('lists the companies with status, size, market, main contact and deal value', async () => {
    answerTables({ companies: ok(ROWS) });
    renderPage();
    const aqua = within((await screen.findByText('AquaPure Systems')).closest('tr') as HTMLElement);
    expect(aqua.getByText('In flow')).toBeInTheDocument();
    expect(aqua.getByText('Medium')).toBeInTheDocument();
    expect(aqua.getByText('India')).toBeInTheDocument();
    expect(aqua.getByText('Noa Levi')).toBeInTheDocument();
    expect(aqua.getByText('US$45,000')).toBeInTheDocument();
    expect(within(screen.getByText('Galil Foods').closest('tr') as HTMLElement).getByText('Client')).toBeInTheDocument();
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
  });

  it('filters by search text and by the kind of company', async () => {
    const user = userEvent.setup();
    answerTables({ companies: ok(ROWS) });
    renderPage();
    await screen.findByText('AquaPure Systems');
    await user.type(screen.getByRole('searchbox', { name: 'Search by name, sector or contact' }), 'noa');
    expect(screen.queryByText('Galil Foods')).not.toBeInTheDocument();
    expect(screen.getByText('1 of 2')).toBeInTheDocument();
    await user.clear(screen.getByRole('searchbox'));
    await user.click(screen.getByRole('radio', { name: /Clients/ }));
    expect(screen.queryByText('AquaPure Systems')).not.toBeInTheDocument();
    expect(screen.getByText('Galil Foods')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(screen.getByText('No companies match the search')).toBeInTheDocument();
  });

  it('sorts by deal value, largest first on the first click', async () => {
    const user = userEvent.setup();
    answerTables({ companies: ok([row(3, 'Arava'), ...ROWS]) });
    renderPage();
    await screen.findByText('Arava');
    await user.click(screen.getByRole('button', { name: 'Deal value' }));
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('AquaPure Systems');
    expect(screen.getByRole('columnheader', { name: 'Deal value' })).toHaveAttribute('aria-sort', 'descending');
  });

  it('opens the company page from a row', async () => {
    const user = userEvent.setup();
    answerTables({ companies: ok(ROWS) });
    renderPage();
    await user.click(await screen.findByText('Galil Foods'));
    expect(screen.getByText('The company page')).toBeInTheDocument();
  });

  it('says so when there are no companies, and when the list cannot be read', async () => {
    answerTables({ companies: ok([]) });
    const first = renderPage();
    expect(await screen.findByText('No companies yet')).toBeInTheDocument();
    first.unmount();
    answerTables({ companies: failed('permission denied for table companies') });
    renderPage();
    expect(await screen.findByText('permission denied for table companies')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('checks a new company before saving: required fields, length and numbers', async () => {
    const user = userEvent.setup();
    const { companies } = answerTables({ companies: ok([]) });
    renderPage();
    await screen.findByText('No companies yet');
    await user.click(screen.getAllByRole('button', { name: /New company/ })[0] as HTMLElement);
    const dialog = within(screen.getByRole('dialog', { name: 'New company' }));
    await user.click(dialog.getByRole('button', { name: 'Create' }));
    expect(dialog.getAllByText('This field is required')).toHaveLength(2); // the country starts as Israel
    await user.click(dialog.getByRole('textbox', { name: /^Name/ }));
    await user.paste('x'.repeat(201));
    await user.type(dialog.getByRole('textbox', { name: /^Sector/ }), 'Water');
    await user.type(dialog.getByRole('textbox', { name: /^Employees/ }), 'many');
    await user.click(dialog.getByRole('button', { name: 'Create' }));
    expect(dialog.getByText('Name can be at most 200 characters.')).toBeInTheDocument();
    expect(dialog.getByText('Enter a whole number, or a range such as 50–200.')).toBeInTheDocument();
    expect(companies.some((query) => query.argsOf('insert'))).toBe(false);
  });

  it('warns about a company with the same name, then creates the company and opens its page', async () => {
    const user = userEvent.setup();
    answerTables({ companies: ok(ROWS) });
    renderPage();
    await screen.findByText('Galil Foods');
    await user.keyboard('n');
    const dialog = within(screen.getByRole('dialog', { name: 'New company' }));
    await user.type(dialog.getByRole('textbox', { name: /^Name/ }), 'Galil Foods');
    await user.type(dialog.getByRole('textbox', { name: /^Sector/ }), 'Food');
    await user.type(dialog.getByRole('textbox', { name: /^Employees/ }), '50-200');
    await user.type(dialog.getByRole('textbox', { name: /^Annual revenue/ }), '3,000,000');
    expect(await dialog.findByText('A company like this already exists:')).toBeInTheDocument();
    expect(dialog.getByRole('link', { name: 'Galil Foods' })).toHaveAttribute('href', '/companies/2');

    const { companies } = answerTables({ companies: ok({ id: 9, name: 'Galil Foods' }) });
    await user.click(dialog.getByRole('button', { name: 'Create' }));
    expect(await screen.findByText('The company page')).toBeInTheDocument();
    const insert = companies.find((query) => query.argsOf('insert'));
    expect(insert?.argsOf('insert')).toEqual([{
      name: 'Galil Foods', industry: 'Food', country: 'Israel', website: null, employees_min: 50, employees_max: 200, revenue_usd_min: 3000000,
      revenue_usd_max: 3000000, registry_number: null,
    }]);
  });

  it('opens the new-company dialog at once for /companies?new=1', async () => {
    answerTables({ companies: ok(ROWS) });
    renderWithProviders(<Routes><Route path="/companies" element={<CompaniesPage />} /></Routes>, { route: '/companies?new=1' });
    expect(await screen.findByRole('dialog', { name: 'New company' })).toBeInTheDocument();
  });

  it('renders in Hebrew', async () => {
    answerTables({ companies: ok(ROWS) });
    renderPage('he');
    expect(await screen.findByText('AquaPure Systems')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'חברה' })).toBeInTheDocument();
    expect(screen.getByText('בתהליך', { selector: 'span' })).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement).toHaveAttribute('dir', 'rtl'));
  });
});
