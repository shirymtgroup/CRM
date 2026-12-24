import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerTables, failed, fakeQuery, ok, type FakeAnswer } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { resetMediaQueries, setMediaQuery } from '@/test/matchMedia.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { PHONE_QUERY } from '@/shared/ui/index.ts';
import { PREFS_KEY } from '../board/prefs.ts';
import { CompaniesPage } from './CompaniesPage.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'shir', email: 'shir@example.com', display_name: 'Shir' }) }));

const SHIR = { id: 'shir', display_name: 'Shir Cohen' };
const OMER = { id: 'omer', display_name: 'Omer Levi' };
const lead = (extra: Record<string, unknown> = {}) => ({
  id: 40, status: 'open', stage: 'approach', close_reason: null, approach_step: null, owner_id: 'shir', close_note: null, created_at: '2026-12-01T08:00:00+00:00', ...extra,
});

const row = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, industry: 'Water', country: 'Israel', website: `${name.split(' ')[0]?.toLowerCase()}.example`, employees_min: 120, employees_max: 120,
  revenue_usd_min: null, revenue_usd_max: null, kind: 'company', is_client: false, origin: 'manual', updated_at: '2026-12-01T08:00:00+00:00', markets: {}, description: null,
  notes: null, reapproach: null, original_disqualification: null, search_template_codes: [], outreach_owner_id: null, verified_contacts: [{ count: 0 }],
  accepted_leads: [], people: [], open_leads: [], board_leads: [], open_tasks: [], outbound: [], ...extra,
});

const ROWS = [
  row(1, 'AquaPure Systems', {
    board_leads: [lead({ id: 41, approach_step: 'linkedin_sent' })],
    people: [{ id: 5, full_name: 'Noa Levi', job_title: 'VP Sales', email: 'noa@aquapure.example', phone: '+972 50 123 4567', linkedin_url: 'linkedin.com/in/noa' }],
    open_tasks: [{ id: 71, description: 'Send the price list', due_date: '2020-01-05', assignee_id: 'shir' }],
    outbound: [{ occurred_at: '2026-12-02T08:00:00+00:00' }, { occurred_at: '2026-12-09T08:00:00+00:00' }],
    search_template_codes: ['SH1'], reapproach: 'approach', notes: 'Met at the expo',
  }),
  row(2, 'Galil Foods', { industry: 'Food', is_client: true, board_leads: [lead({ id: 42, approach_step: 'linkedin_sent', owner_id: 'omer' })] }),
  row(3, 'Negev Solar', { industry: 'Energy', board_leads: [lead({ id: 43, status: 'lost', close_reason: 'not_interested', close_note: 'Budget frozen' })] }),
  row(4, 'Tavor Dairy', { industry: 'Food', outreach_owner_id: null }),
];

const TABLES = (companies: FakeAnswer = ok(ROWS)) => ({
  companies, profiles: ok([OMER, SHIR]), search_templates: ok([{ code: 'SH1', name: 'India' }, { code: 'SH3', name: 'One-off' }]), tasks: ok({ id: 71 }),
});

function renderPage(language: 'en' | 'he' = 'en', route = '/companies') {
  return renderWithProviders(
    <Routes>
      <Route path="/companies" element={<CompaniesPage />} />
      <Route path="/companies/:id" element={<p>The company page</p>} />
    </Routes>,
    { route, language },
  );
}

/** The group section whose title button reads `title`. */
function group(title: string) {
  return screen.getByRole('button', { name: title, expanded: true }).closest('section') as HTMLElement;
}
const rowOf = (name: string) => screen.getByRole('button', { name }).closest('tr') as HTMLElement;
const groupTitles = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

/**
 * From here on the list is never read again: a read after a write stays pending, so what the test sees is the cache the
 * board itself wrote (the optimistic change, or the rollback), not a refetch of the same fake rows.
 */
function holdListReads() {
  const answer = fakeSupabase.from.getMockImplementation();
  fakeSupabase.from.mockImplementation((table: string) => {
    if (table !== 'companies') return answer?.(table);
    const query = fakeQuery();
    query.then = () => new Promise<never>(() => undefined);
    return query;
  });
}

afterEach(() => {
  fakeSupabase.rpc.mockReset();
});

describe('CompaniesPage: the board', () => {
  it('shows skeleton rows while the list loads', () => {
    answerTables(TABLES());
    renderPage();
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeInTheDocument();
  });

  it('groups by status in the order of the work, with counts, and fills each row', async () => {
    answerTables(TABLES());
    renderPage();
    await screen.findByRole('button', { name: 'AquaPure Systems' });
    expect(groupTitles()).toEqual(['LinkedIn message sent', 'Not interested', 'No lead']);
    const linkedin = within(group('LinkedIn message sent'));
    expect(linkedin.getByText('2 companies')).toBeInTheDocument();
    expect(linkedin.getByRole('table', { name: 'LinkedIn message sent: 2 companies' })).toBeInTheDocument();
    const aqua = within(rowOf('AquaPure Systems'));
    expect(aqua.getByRole('button', { name: 'Status: LinkedIn message sent' })).toBeInTheDocument();
    expect(aqua.getByRole('button', { name: 'Owner: Shir Cohen' })).toBeInTheDocument();
    expect(aqua.getByText('Noa Levi')).toBeInTheDocument();
    expect(aqua.getByText('VP Sales')).toBeInTheDocument();
    expect(aqua.getByRole('button', { name: /Next step of AquaPure Systems.*Send the price list/ })).toBeInTheDocument();
    expect(aqua.getByLabelText('Next step date of AquaPure Systems')).toHaveValue('2020-01-05');
    expect(aqua.getByText('Overdue')).toBeInTheDocument();
    expect(aqua.getByRole('button', { name: 'Mandate: SH1' })).toBeInTheDocument();
    expect(aqua.getByRole('button', { name: 'Approach again: Approach' })).toBeInTheDocument();
    expect(within(rowOf('Galil Foods')).getByText('Client')).toBeInTheDocument();
    expect(within(rowOf('Tavor Dairy')).getByRole('button', { name: 'Owner: Unassigned' })).toBeInTheDocument();
    // "x of y" is said only while something filters.
    expect(screen.queryByText('4 of 4')).not.toBeInTheDocument();
    // The column titles show once, over the first group; the others keep theirs for screen readers.
    expect(linkedin.getByRole('button', { name: 'Company' })).toBeInTheDocument();
    expect(within(group('No lead')).getByRole('columnheader', { name: 'Company' })).toBeInTheDocument();
    expect(within(group('No lead')).queryByRole('button', { name: 'Company' })).not.toBeInTheDocument();
  });

  it('a closed company is not overdue', async () => {
    const closed = row(5, 'Arava', { board_leads: [lead({ status: 'lost', close_reason: 'no_answer' })], open_tasks: [{ id: 9, description: 'x', due_date: '2020-01-01', assignee_id: null }] });
    answerTables(TABLES(ok([closed])));
    renderPage();
    await screen.findByRole('button', { name: 'Arava' });
    expect(screen.queryByText('Overdue')).not.toBeInTheDocument();
  });

  it('puts the work columns first, and truncated text keeps its full value as a tooltip', async () => {
    const long = row(6, 'Kibbutz Ein Gedi Water Technologies and Desalination Ltd', { industry: 'Water treatment, desalination and irrigation systems' });
    answerTables(TABLES(ok([...ROWS, long])));
    renderPage();
    await screen.findByRole('button', { name: 'AquaPure Systems' });
    const headers = within(group('LinkedIn message sent')).getAllByRole('columnheader').map((th) => th.textContent);
    expect(headers).toEqual(['Company', 'Status', 'Owner', 'Next step', 'Next step date', 'Approach again', 'Contact', 'Last touch', 'Mandate', 'Segment']);
    const widths = [...(within(group('LinkedIn message sent')).getByRole('table').querySelectorAll('col'))].map((col) => col.style.width);
    expect(widths).toEqual(['36px', '210px', '150px', '130px', '240px', '105px', '130px', '160px', '90px', '100px', '150px']);
    expect(screen.getByRole('button', { name: long.name })).toHaveAttribute('title', long.name);
    expect(within(rowOf(long.name)).getByTitle('Water treatment, desalination and irrigation systems')).toBeInTheDocument();
    expect(within(rowOf('AquaPure Systems')).getByTitle('Send the price list')).toBeInTheDocument();
  });

  it('shows dates short, with the year only when it is not this year, and a dash for a missing date', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T10:00:00Z') });
    try {
      answerTables(TABLES());
      const first = renderPage();
      await screen.findByRole('button', { name: 'AquaPure Systems' });
      const aqua = within(rowOf('AquaPure Systems'));
      expect(aqua.getByText('9 Dec')).toBeInTheDocument();
      expect(aqua.getByTestId('date-shown')).toHaveTextContent('5 Jan 2020');
      const galil = within(rowOf('Galil Foods'));
      expect(galil.getByTestId('date-shown')).toHaveTextContent('—');
      expect(galil.getByLabelText('Next step date of Galil Foods')).toBeDisabled();
      first.unmount();
      answerTables(TABLES());
      renderPage('he');
      await screen.findByRole('button', { name: 'AquaPure Systems' });
      expect(within(rowOf('AquaPure Systems')).getByText('9.12')).toBeInTheDocument();
      expect(within(rowOf('AquaPure Systems')).getByTestId('date-shown')).toHaveTextContent('5.1.20');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the date of a next step still being saved disabled until the database gives it an id', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    let answer: (value: unknown) => void = () => undefined;
    renderPage();
    const galil = within(await screen.findByRole('row', { name: /Galil Foods/ }));
    const insert = fakeQuery();
    const pending = new Promise<FakeAnswer>((done) => { answer = done as (value: unknown) => void; });
    insert.then = (resolve, reject) => pending.then(resolve, reject);
    const answerOthers = fakeSupabase.from.getMockImplementation();
    fakeSupabase.from.mockImplementation((table: string) => (table === 'tasks' ? insert : answerOthers?.(table)));
    await user.click(galil.getByRole('button', { name: /Next step of Galil Foods/ }));
    await user.type(galil.getByRole('textbox'), 'Intro call{Enter}');
    expect(galil.getByRole('button', { name: /Next step of Galil Foods.*Intro call/ })).toBeInTheDocument();
    expect(galil.getByLabelText('Next step date of Galil Foods')).toBeDisabled();
    await act(async () => answer({ data: { id: 99 }, error: null }));
  });

  it('regroups by owner and by segment, and remembers the choice', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    renderPage();
    await screen.findByRole('button', { name: 'AquaPure Systems' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Group by' }), 'owner');
    expect(groupTitles()).toEqual(['Omer Levi', 'Shir Cohen', 'Unassigned']);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Group by' }), 'segment');
    expect(groupTitles()).toEqual(['Energy', 'Food', 'Water']);
    expect(JSON.parse(window.localStorage.getItem(PREFS_KEY) ?? '{}')).toMatchObject({ groupBy: 'segment' });
  });

  it('sorts inside the groups by a column, then the other way', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    renderPage();
    await screen.findByRole('button', { name: 'AquaPure Systems' });
    const names = () => within(group('LinkedIn message sent')).getAllByRole('row').slice(1).map((tr) => tr.querySelector('[data-focus-key^="open-"]')?.textContent);
    expect(names()).toEqual(['AquaPure Systems', 'Galil Foods']);
    await user.click(within(group('LinkedIn message sent')).getByRole('button', { name: 'Company' }));
    expect(names()).toEqual(['Galil Foods', 'AquaPure Systems']);
    expect(within(group('LinkedIn message sent')).getByRole('columnheader', { name: 'Company' })).toHaveAttribute('aria-sort', 'descending');
    await user.click(within(group('LinkedIn message sent')).getByRole('button', { name: 'Owner' }));
    expect(names()).toEqual(['Galil Foods', 'AquaPure Systems']); // Omer before Shir
  });

  it('filters by search text (also the next step), by owner and hides closed companies', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    renderPage();
    await screen.findByRole('button', { name: 'AquaPure Systems' });
    await user.type(screen.getByRole('searchbox', { name: 'Search company, contact, segment or next step' }), 'price list');
    expect(screen.getByText('1 of 4')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Galil Foods' })).not.toBeInTheDocument();
    await user.clear(screen.getByRole('searchbox'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Owner' }), 'omer');
    expect(screen.getByText('1 of 4')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Galil Foods' })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Owner' }), '-');
    expect(screen.getByRole('button', { name: 'Tavor Dairy' })).toBeInTheDocument();
    expect(screen.getByText('1 of 4')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Owner' }), '*');
    await user.click(screen.getByRole('checkbox', { name: 'Hide closed' }));
    expect(screen.queryByRole('button', { name: 'Negev Solar' })).not.toBeInTheDocument();
    expect(screen.getByText('3 of 4')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(screen.getByText('No companies match the search')).toBeInTheDocument();
  });

  it('changes the status from the picker: the row moves to its new group at once and the gate is called', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    let answer: (value: unknown) => void = () => undefined;
    fakeSupabase.rpc.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    renderPage();
    await user.click(within(await screen.findByRole('row', { name: /Tavor Dairy/ })).getByRole('button', { name: 'Status: No lead' }));
    const picker = screen.getByRole('listbox', { name: 'Status of Tavor Dairy' });
    expect(within(picker).getAllByRole('option')).toHaveLength(11);
    await user.click(within(picker).getByRole('option', { name: 'E-mail sent' }));
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_tracker_status', { p_company_id: 4, p_status: 'email_sent' });
    expect(within(group('E-mail sent')).getByRole('button', { name: 'Tavor Dairy' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'No lead', expanded: true })).not.toBeInTheDocument();
    // Focus comes back to the status cell, now in its new group.
    await waitFor(() => expect(within(rowOf('Tavor Dairy')).getByRole('button', { name: 'Status: E-mail sent' })).toHaveFocus());
    await act(async () => answer({ data: lead({ id: 50 }), error: null }));
  });

  it('puts a refused change back and says why', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Only a signed-in person can do this.', code: '42501' } });
    renderPage();
    const tavor = await screen.findByRole('row', { name: /Tavor Dairy/ });
    holdListReads();
    await user.click(within(tavor).getByRole('button', { name: 'Status: No lead' }));
    await user.click(within(screen.getByRole('listbox', { name: 'Status of Tavor Dairy' })).getByRole('option', { name: 'Call / meeting' }));
    expect(await screen.findByText('The change was not saved')).toBeInTheDocument();
    expect(screen.getByText('Only a signed-in person can do this.')).toBeInTheDocument();
    expect(within(rowOf('Tavor Dairy')).getByRole('button', { name: 'Status: No lead' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Call / meeting', expanded: true })).not.toBeInTheDocument();
  });

  it('keeps the picker open on a late scroll event that moved nothing, and closes it once its cell has moved', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    renderPage();
    const cell = within(await screen.findByRole('row', { name: /Tavor Dairy/ })).getByRole('button', { name: 'Status: No lead' });
    let top = 200;
    cell.getBoundingClientRect = () => new DOMRect(100, top, 130, 36);
    await user.click(cell);
    expect(screen.getByRole('listbox', { name: 'Status of Tavor Dairy' })).toBeInTheDocument();
    // The scroll that brought the row into view ended before the click; its event arrives after the list opened.
    fireEvent.scroll(document);
    expect(screen.getByRole('listbox', { name: 'Status of Tavor Dairy' })).toBeInTheDocument();
    top = 160;
    fireEvent.scroll(document);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('works the picker from the keyboard', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    fakeSupabase.rpc.mockResolvedValue({ data: lead(), error: null });
    renderPage();
    const cell = within(await screen.findByRole('row', { name: /Tavor Dairy/ })).getByRole('button', { name: 'Status: No lead' });
    cell.focus();
    await user.keyboard('{ArrowDown}');
    const picker = screen.getByRole('listbox', { name: 'Status of Tavor Dairy' });
    expect(within(picker).getByRole('option', { name: 'Not started' })).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(within(picker).getByRole('option', { name: 'Connection accepted' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(within(picker).getByRole('option', { name: 'Not relevant' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await waitFor(() => expect(cell).toHaveFocus());
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    await user.keyboard('{Home}{Enter}');
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_tracker_status', { p_company_id: 4, p_status: 'not_started' });
  });

  it('puts the row back and says why when the gate refuses', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Agents cannot change the board status.', code: '42501' } });
    renderPage();
    const galil = await screen.findByRole('row', { name: /Galil Foods/ });
    holdListReads();
    await user.click(within(galil).getByRole('button', { name: 'Status: LinkedIn message sent' }));
    await user.click(screen.getByRole('option', { name: 'Proposal' }));
    expect(await screen.findByText('The change was not saved')).toBeInTheDocument();
    expect(screen.getByText('Agents cannot change the board status.')).toBeInTheDocument();
    expect(within(group('LinkedIn message sent')).getByRole('button', { name: 'Galil Foods' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Proposal', expanded: true })).not.toBeInTheDocument();
  });

  it('changes the owner through assign_lead when there is a lead, and offers no "unassigned" then', async () => {
    const user = userEvent.setup();
    const { companies } = answerTables(TABLES());
    fakeSupabase.rpc.mockResolvedValue({ data: lead(), error: null });
    renderPage();
    await user.click(within(await screen.findByRole('row', { name: /AquaPure/ })).getByRole('button', { name: 'Owner: Shir Cohen' }));
    const picker = within(screen.getByRole('listbox', { name: 'Owner of AquaPure Systems' }));
    expect(picker.getByRole('option', { name: /Unassigned/ })).toHaveAttribute('aria-disabled', 'true');
    await user.click(picker.getByRole('option', { name: 'Omer Levi' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('assign_lead', { p_lead_id: 41, p_owner_id: 'omer' }));
    await waitFor(() => expect(companies.some((query) => query.argsOf('update')?.[0] !== undefined)).toBe(true));
    const update = companies.find((query) => query.argsOf('update'));
    expect(update?.argsOf('update')).toEqual([{ outreach_owner_id: 'omer' }]);
    expect(update?.calls).toContainEqual(['eq', 'id', 1]);
  });

  it('edits the next step in place: Enter saves, Escape cancels', async () => {
    const user = userEvent.setup();
    const { tasks } = answerTables(TABLES());
    renderPage();
    const aqua = within(await screen.findByRole('row', { name: /AquaPure/ }));
    await user.click(aqua.getByRole('button', { name: /Next step of AquaPure Systems/ }));
    await user.clear(aqua.getByRole('textbox', { name: 'Next step of AquaPure Systems' }));
    await user.type(aqua.getByRole('textbox', { name: 'Next step of AquaPure Systems' }), 'Call Noa{Escape}');
    expect(tasks).toHaveLength(0);
    expect(aqua.getByRole('button', { name: /Send the price list/ })).toBeInTheDocument();
    await user.click(aqua.getByRole('button', { name: /Next step of AquaPure Systems/ }));
    await user.clear(aqua.getByRole('textbox', { name: 'Next step of AquaPure Systems' }));
    await user.type(aqua.getByRole('textbox', { name: 'Next step of AquaPure Systems' }), 'Call Noa{Enter}');
    await waitFor(() => expect(tasks[0]?.argsOf('update')).toEqual([{ description: 'Call Noa' }]));
    expect(tasks[0]?.calls).toContainEqual(['eq', 'id', 71]);
  });

  it('creates the next-step task for the owner when the company has none', async () => {
    const user = userEvent.setup();
    const { tasks } = answerTables(TABLES());
    renderPage();
    const galil = within(await screen.findByRole('row', { name: /Galil Foods/ }));
    expect(galil.getByLabelText('Next step date of Galil Foods')).toBeDisabled();
    await user.click(galil.getByRole('button', { name: /Next step of Galil Foods/ }));
    await user.type(galil.getByRole('textbox'), 'Intro call{Enter}');
    await waitFor(() => expect(tasks[0]?.argsOf('insert')).toEqual([{
      company_id: 2, lead_id: 42, description: 'Intro call', assignee_id: 'omer', due_date: null, is_client_commitment: false,
    }]));
  });

  it('sets the next step date; a half-typed year is not saved', async () => {
    const { tasks } = answerTables(TABLES());
    renderPage();
    const field = within(await screen.findByRole('row', { name: /AquaPure/ })).getByLabelText('Next step date of AquaPure Systems');
    fireEvent.change(field, { target: { value: '0002-01-05' } });
    expect(tasks).toHaveLength(0);
    fireEvent.change(field, { target: { value: '2099-03-01' } });
    await waitFor(() => expect(tasks[0]?.argsOf('update')).toEqual([{ due_date: '2099-03-01' }]));
  });

  it('toggles mandate codes and sets approach-again, clearing it too', async () => {
    const user = userEvent.setup();
    const { companies } = answerTables(TABLES());
    renderPage();
    const aqua = within(await screen.findByRole('row', { name: /AquaPure/ }));
    await user.click(aqua.getByRole('button', { name: 'Mandate: SH1' }));
    const picker = screen.getByRole('listbox', { name: 'Mandate of AquaPure Systems' });
    expect(picker).toHaveAttribute('aria-multiselectable', 'true');
    await user.click(within(picker).getByRole('option', { name: 'SH3 · One-off' }));
    await waitFor(() => expect(companies.find((query) => query.argsOf('update'))?.argsOf('update')).toEqual([{ search_template_codes: ['SH1', 'SH3'] }]));
    await user.keyboard('{Escape}');
    await user.click(aqua.getByRole('button', { name: 'Approach again: Approach' }));
    await user.click(screen.getByRole('option', { name: 'Clear' }));
    await waitFor(() => expect(companies.filter((query) => query.argsOf('update')).at(-1)?.argsOf('update')).toEqual([{ reapproach: null }]));
  });

  it('edits the segment in place', async () => {
    const user = userEvent.setup();
    const { companies } = answerTables(TABLES());
    renderPage();
    const tavor = within(await screen.findByRole('row', { name: /Tavor/ }));
    await user.click(tavor.getByRole('button', { name: /Segment of Tavor Dairy/ }));
    await user.clear(tavor.getByRole('textbox'));
    await user.type(tavor.getByRole('textbox'), 'Dairy{Enter}');
    await waitFor(() => expect(companies.find((query) => query.argsOf('update'))?.argsOf('update')).toEqual([{ industry: 'Dairy' }]));
  });

  it('refuses a segment or a next step longer than the database takes, before writing', async () => {
    const user = userEvent.setup();
    const { companies, tasks } = answerTables(TABLES());
    renderPage();
    const tavor = within(await screen.findByRole('row', { name: /Tavor/ }));
    await user.click(tavor.getByRole('button', { name: /Segment of Tavor Dairy/ }));
    await user.clear(tavor.getByRole('textbox'));
    await user.paste('s'.repeat(121));
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Segment can be at most 120 characters.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(tavor.getByRole('button', { name: /Next step of Tavor Dairy/ }));
    await user.paste('n'.repeat(501));
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Next step can be at most 500 characters.')).toBeInTheDocument();
    expect(companies.some((query) => query.argsOf('update'))).toBe(false);
    expect(tasks).toHaveLength(0);
  });

  it('changes several companies at once from the bulk bar and reports the count', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    fakeSupabase.rpc.mockResolvedValue({ data: lead(), error: null });
    renderPage();
    await user.click(await screen.findByRole('checkbox', { name: 'Select every company in LinkedIn message sent' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Tavor Dairy' }));
    const bar = within(screen.getByRole('toolbar', { name: 'Change the selected companies' }));
    expect(bar.getByText('3 selected')).toBeInTheDocument();
    await user.click(bar.getByRole('button', { name: 'Set status' }));
    await user.click(screen.getByRole('option', { name: 'Reminder sent' }));
    expect(await screen.findByText('3 companies updated')).toBeInTheDocument();
    expect(fakeSupabase.rpc.mock.calls.map((call) => call[1])).toEqual([
      { p_company_id: 1, p_status: 'reminder_sent' }, { p_company_id: 2, p_status: 'reminder_sent' }, { p_company_id: 4, p_status: 'reminder_sent' },
    ]);
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
  });

  it('says how many bulk changes failed', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    fakeSupabase.rpc.mockResolvedValueOnce({ data: lead(), error: null }).mockResolvedValueOnce({ data: null, error: { message: 'Lead 42 is locked.' } });
    renderPage();
    const all = await screen.findByRole('checkbox', { name: 'Select every company in LinkedIn message sent' });
    holdListReads();
    await user.click(all);
    await user.click(within(screen.getByRole('toolbar')).getByRole('button', { name: 'Set status' }));
    await user.click(screen.getByRole('option', { name: 'Proposal' }));
    expect(await screen.findByText('1 of 2 companies were not updated')).toBeInTheDocument();
    expect(screen.getByText('Lead 42 is locked.')).toBeInTheDocument();
    // The refused company is back in its group; the saved one stays where its change put it.
    expect(within(group('LinkedIn message sent')).getByRole('button', { name: 'Galil Foods' })).toBeInTheDocument();
    expect(within(group('Proposal')).getByRole('button', { name: 'AquaPure Systems' })).toBeInTheDocument();
  });

  it('changes only the selected companies the filters still show, and drops the hidden ones from the selection', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    fakeSupabase.rpc.mockResolvedValue({ data: lead(), error: null });
    renderPage();
    await user.click(await screen.findByRole('checkbox', { name: 'Select AquaPure Systems' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Negev Solar' }));
    await user.click(screen.getByRole('button', { name: 'No lead', expanded: true }));
    expect(within(screen.getByRole('toolbar')).getByText('2 selected'));
    await user.click(screen.getByRole('checkbox', { name: 'Hide closed' }));
    const bar = within(screen.getByRole('toolbar', { name: 'Change the selected companies' }));
    expect(bar.getByText('1 selected')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Hide closed' }));
    expect(screen.getByRole('checkbox', { name: 'Select Negev Solar' })).not.toBeChecked();
    await user.click(bar.getByRole('button', { name: 'Set status' }));
    await user.click(screen.getByRole('option', { name: 'Reminder sent' }));
    expect(await screen.findByText('1 company updated')).toBeInTheDocument();
    expect(fakeSupabase.rpc.mock.calls.map((call) => call[1])).toEqual([{ p_company_id: 1, p_status: 'reminder_sent' }]);
  });

  it('a company in a collapsed group stays selected and is changed with the rest', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    fakeSupabase.rpc.mockResolvedValue({ data: lead(), error: null });
    renderPage();
    await user.click(await screen.findByRole('checkbox', { name: 'Select Tavor Dairy' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Galil Foods' }));
    await user.click(screen.getByRole('button', { name: 'No lead', expanded: true }));
    const bar = within(screen.getByRole('toolbar', { name: 'Change the selected companies' }));
    expect(bar.getByText('2 selected')).toBeInTheDocument();
    await user.click(bar.getByRole('button', { name: 'Set status' }));
    await user.click(screen.getByRole('option', { name: 'Not started' }));
    expect(await screen.findByText('2 companies updated')).toBeInTheDocument();
  });

  it('bulk "unassigned" leaves the companies with a lead their owner, and says so', async () => {
    const user = userEvent.setup();
    const { companies } = answerTables(TABLES(ok([...ROWS, row(5, 'Arava Agri', { outreach_owner_id: 'omer' })])));
    renderPage();
    await user.click(await screen.findByRole('checkbox', { name: 'Select every company in LinkedIn message sent' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select every company in No lead' }));
    const bar = within(screen.getByRole('toolbar', { name: 'Change the selected companies' }));
    expect(bar.getByText('4 selected')).toBeInTheDocument();
    await user.click(bar.getByRole('button', { name: 'Set owner' }));
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Unassigned' }));
    expect(await screen.findByText('2 updated · 2 with a lead keep their owner')).toBeInTheDocument();
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
    const updates = companies.filter((query) => query.argsOf('update'));
    expect(updates.map((query) => query.calls.find((call) => call[0] === 'eq')?.[2])).toEqual([5, 4]);
    expect(within(rowOf('AquaPure Systems')).getByRole('button', { name: 'Owner: Shir Cohen' })).toBeInTheDocument();
  });

  it('collapses a group, shows its spread, and keeps it collapsed next time', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    const first = renderPage();
    await user.click(await screen.findByRole('button', { name: 'LinkedIn message sent', expanded: true }));
    expect(screen.queryByRole('button', { name: 'AquaPure Systems' })).not.toBeInTheDocument();
    const shut = screen.getByRole('button', { name: 'LinkedIn message sent', expanded: false }).closest('section') as HTMLElement;
    expect(within(shut).getByRole('img', { name: 'Owner: Omer Levi 1, Shir Cohen 1' })).toBeInTheDocument();
    first.unmount();
    answerTables(TABLES());
    renderPage();
    expect(await screen.findByRole('button', { name: 'LinkedIn message sent', expanded: false })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'LinkedIn message sent', expanded: false }));
    expect(screen.getByRole('button', { name: 'AquaPure Systems' })).toBeInTheDocument();
  });

  it('exports the companies shown with the board columns', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => { blobs.push(blob); return 'blob:x'; });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderPage();
    await screen.findByRole('button', { name: 'AquaPure Systems' });
    await user.click(screen.getByRole('checkbox', { name: 'Hide closed' }));
    await user.click(screen.getByRole('button', { name: 'Export the list to a file' }));
    const text = await blobs[0]?.text() ?? '';
    const [header, ...lines] = text.replace(/^\uFEFF/, '').split('\r\n');
    // The board's column order.
    expect(header).toBe('Company,Company or fund,Client,Status,Owner,Next step,Next step date,Approach again,Contact,Job title,Last touch,Touches,Mandate,Segment');
    expect(lines).toEqual([
      'AquaPure Systems,Company,,LinkedIn message sent,Shir Cohen,Send the price list,2020-01-05,Approach,Noa Levi,VP Sales,2026-12-09,2,SH1,Water',
      'Galil Foods,Company,Client,LinkedIn message sent,Omer Levi,,,,,,,0,,Food',
      'Tavor Dairy,Company,,No lead,,,,,,,,0,,Food',
    ]);
    click.mockRestore();
  });

  it('says so when there are no companies, and when the list cannot be read', async () => {
    answerTables(TABLES(ok([])));
    const first = renderPage();
    expect(await screen.findByText('No companies yet')).toBeInTheDocument();
    first.unmount();
    answerTables(TABLES(failed('permission denied for table companies')));
    renderPage();
    expect(await screen.findByText('permission denied for table companies')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('renders in Hebrew, right to left', async () => {
    answerTables(TABLES());
    renderPage('he');
    expect(await screen.findByRole('button', { name: 'AquaPure Systems' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'נשלחה הודעה בלינקדאין', expanded: true })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'סגמנט' }).length).toBeGreaterThan(0);
    expect(within(rowOf('AquaPure Systems')).getByRole('button', { name: 'פנייה מחדש: לפנות' })).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement).toHaveAttribute('dir', 'rtl'));
  });
});

describe('CompaniesPage: the side panel', () => {
  it('opens from the name with the company in full, and saves its fields when they are left', async () => {
    const user = userEvent.setup();
    const { companies } = answerTables(TABLES());
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'AquaPure Systems' }));
    const panel = within(screen.getByRole('complementary', { name: 'AquaPure Systems' }));
    expect(panel.getByRole('link', { name: 'Open the company page' })).toHaveAttribute('href', '/companies/1');
    expect(panel.getByRole('link', { name: /aquapure\.example/ })).toHaveAttribute('href', 'https://aquapure.example');
    expect(panel.getByText(/^2 · last on 9 Dec/)).toBeInTheDocument();
    expect(panel.getByRole('link', { name: 'E-mail Noa Levi' })).toHaveAttribute('href', 'mailto:noa@aquapure.example');
    expect(panel.getByRole('link', { name: 'Call Noa Levi' })).toHaveAttribute('href', 'tel:+972501234567');
    expect(panel.getByRole('link', { name: /LinkedIn/ })).toHaveAttribute('href', 'https://linkedin.com/in/noa');
    expect(panel.getByRole('textbox', { name: 'What to do' })).toHaveValue('Send the price list');
    await user.clear(panel.getByRole('textbox', { name: 'Notes' }));
    await user.type(panel.getByRole('textbox', { name: 'Notes' }), 'Met twice');
    await user.click(panel.getByRole('textbox', { name: 'Original reason for disqualification' }));
    await waitFor(() => expect(companies.find((query) => query.argsOf('update'))?.argsOf('update')).toEqual([{ notes: 'Met twice' }]));
    await user.type(panel.getByRole('textbox', { name: 'Original reason for disqualification' }), 'Too small in 2025');
    await user.tab();
    await waitFor(() => expect(companies.filter((query) => query.argsOf('update')).at(-1)?.argsOf('update')).toEqual([{ original_disqualification: 'Too small in 2025' }]));
  });

  it('keeps the database limits on the notes, the original disqualification and the next step, with the error under the field', async () => {
    const user = userEvent.setup();
    const { companies, tasks } = answerTables(TABLES());
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'AquaPure Systems' }));
    const panel = within(screen.getByRole('complementary', { name: 'AquaPure Systems' }));
    const reason = panel.getByRole('textbox', { name: 'Original reason for disqualification' });
    await user.click(reason);
    await user.paste('x'.repeat(501));
    await user.tab();
    expect(reason).toHaveAttribute('aria-invalid', 'true');
    expect(reason).toHaveAccessibleDescription('Original reason for disqualification can be at most 500 characters.');
    const notes = panel.getByRole('textbox', { name: 'Notes' });
    await user.clear(notes);
    await user.paste('y'.repeat(5001));
    await user.tab();
    expect(notes).toHaveAccessibleDescription('Notes can be at most 5000 characters.');
    const what = panel.getByRole('textbox', { name: 'What to do' });
    await user.clear(what);
    await user.paste('z'.repeat(501));
    await user.tab();
    expect(what).toHaveAccessibleDescription('What to do can be at most 500 characters.');
    expect(companies.some((query) => query.argsOf('update'))).toBe(false);
    expect(tasks).toHaveLength(0);
    expect(screen.queryByText('The change was not saved')).not.toBeInTheDocument();
    // Shortened to the limit, it saves and the error goes.
    await user.clear(reason);
    await user.paste('x'.repeat(500));
    await user.tab();
    expect(reason).not.toHaveAttribute('aria-invalid');
    await waitFor(() => expect(companies.find((query) => query.argsOf('update'))?.argsOf('update')).toEqual([{ original_disqualification: 'x'.repeat(500) }]));
  });

  it('changes the status from the panel too, and marks the next step done', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    fakeSupabase.rpc.mockResolvedValue({ data: 1, error: null });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'AquaPure Systems' }));
    const panel = within(screen.getByRole('complementary', { name: 'AquaPure Systems' }));
    await user.click(panel.getByRole('button', { name: 'Mark done' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('complete_tasks', { p_ids: [71] }));
    expect(await screen.findByText('The next step was marked done')).toBeInTheDocument();
    await user.click(panel.getByRole('button', { name: 'Status: LinkedIn message sent' }));
    await user.click(screen.getByRole('option', { name: 'Call / meeting' }));
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_tracker_status', { p_company_id: 1, p_status: 'meeting' });
  });

  it('shows the close note of a lost lead', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Negev Solar' }));
    expect(within(screen.getByRole('complementary', { name: 'Negev Solar' })).getByText('Budget frozen')).toBeInTheDocument();
  });

  it('steps to the previous and next company the board shows, and closes on Escape', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Galil Foods' }));
    expect(screen.getByRole('complementary', { name: 'Galil Foods' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next company' }));
    expect(screen.getByRole('complementary', { name: 'Negev Solar' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Previous company' }));
    await user.click(screen.getByRole('button', { name: 'Previous company' }));
    expect(screen.getByRole('complementary', { name: 'AquaPure Systems' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous company' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'AquaPure Systems' })).toHaveFocus());
  });
});

describe('CompaniesPage: new company', () => {
  it('opens the new-company dialog from the button, the N key and /companies?new=1', async () => {
    const user = userEvent.setup();
    answerTables(TABLES());
    const first = renderPage();
    await screen.findByRole('button', { name: 'AquaPure Systems' });
    await user.keyboard('n');
    expect(screen.getByRole('dialog', { name: 'New company' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: /^New company/ }));
    expect(screen.getByRole('dialog', { name: 'New company' })).toBeInTheDocument();
    first.unmount();
    answerTables(TABLES());
    renderPage('en', '/companies?new=1');
    expect(await screen.findByRole('dialog', { name: 'New company' })).toBeInTheDocument();
  });

  it('checks a new company before saving: required fields, length and numbers', async () => {
    const user = userEvent.setup();
    const { companies } = answerTables(TABLES(ok([])));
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
    answerTables(TABLES());
    renderPage();
    await screen.findByRole('button', { name: 'Galil Foods' });
    await user.keyboard('n');
    const dialog = within(screen.getByRole('dialog', { name: 'New company' }));
    await user.type(dialog.getByRole('textbox', { name: /^Name/ }), 'Galil Foods');
    await user.type(dialog.getByRole('textbox', { name: /^Sector/ }), 'Food');
    await user.type(dialog.getByRole('textbox', { name: /^Employees/ }), '50-200');
    await user.type(dialog.getByRole('textbox', { name: /^Annual revenue/ }), '3,000,000');
    expect(await dialog.findByText('A company like this already exists:')).toBeInTheDocument();
    expect(dialog.getByRole('link', { name: 'Galil Foods' })).toHaveAttribute('href', '/companies/2');

    const { companies } = answerTables(TABLES(ok({ id: 9, name: 'Galil Foods' })));
    await user.click(dialog.getByRole('button', { name: 'Create' }));
    expect(await screen.findByText('The company page')).toBeInTheDocument();
    const insert = companies.find((query) => query.argsOf('insert'));
    expect(insert?.argsOf('insert')).toEqual([{
      name: 'Galil Foods', kind: 'company', industry: 'Food', country: 'Israel', website: null, employees_min: 50, employees_max: 200, revenue_usd_min: 3000000,
      revenue_usd_max: 3000000, registry_number: null,
    }]);
  });
});

describe('on a phone', () => {
  afterEach(resetMediaQueries);

  it('shows cards instead of the wide table: status, next step and owner, and a tap opens the company', async () => {
    setMediaQuery(PHONE_QUERY, true);
    answerTables(TABLES());
    renderPage();
    const name = await screen.findByRole('button', { name: 'AquaPure Systems' });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const card = within(name.closest('li') as HTMLElement);
    expect(card.getByText('Send the price list')).toBeInTheDocument();
    expect(card.getByText('Overdue')).toBeInTheDocument();
    expect(card.getByText('Owner: Shir Cohen')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Status: LinkedIn message sent' })).toBeInTheDocument();
    await userEvent.click(name);
    expect(await screen.findByRole('complementary', { name: /AquaPure Systems/ })).toBeInTheDocument();
  });
});
