import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok, type FakeAnswer } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { CompanyPage } from './CompanyPage.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

const NOA = {
  id: 5, company_id: 7, full_name: 'Noa Levi', job_title: 'VP Sales', department: 'sales', preferred_language: 'he', preferred_channel: 'email',
  email: 'noa@aquapure.example', phone: '+972 50 000 0000', country: 'Israel', linkedin_url: null, whatsapp_consent: false, verified: true,
  verified_at: '2026-12-08T08:00:00+00:00', verified_by: 'u1', verified_source: 'aquapure.example/team', opted_out_at: null, created_at: '2026-11-01T08:00:00+00:00',
  status: 'confirmed', lead_id: null, source_id: null, source_quote: null, dismiss_reason: null, via_agent: false,
};
const AVI = { ...NOA, id: 6, full_name: 'Avi Mor', job_title: 'CEO', email: null, phone: null, verified: false, verified_at: null, verified_source: null };
const RINA = {
  ...NOA, id: 8, full_name: 'Rina Tal', job_title: 'Head of Export', department: null, verified: false, verified_at: null, verified_source: null,
  status: 'suggested', source_quote: 'Rina Tal leads our export team', via_agent: true,
};
const LEADS = [
  { id: 12, status: 'open', stage: 'meeting', origin: 'research', business_need: 'India entry', target_country: 'India', deal_model: 'retainer',
    expected_value_usd: 45000, via_agent: true, created_at: '2026-11-26T08:00:00+00:00' },
  { id: 4, status: 'needs_review', stage: null, origin: 'research', business_need: 'Water-treatment tender in Gujarat', target_country: 'India',
    deal_model: null, expected_value_usd: 0, via_agent: false, created_at: '2026-11-20T08:00:00+00:00' },
];
const COMPANY = {
  id: 7, name: 'AquaPure Systems', industry: 'Water', country: 'Israel', website: 'aquapure.example', employees_min: 210, employees_max: 210,
  revenue_usd_min: 1000000, revenue_usd_max: 5000000, other_names: ['AquaPure Ltd'],
  registry_number: null, export_proof: 'proven', origin: 'research', kind: 'company', is_client: false, via_agent: true, notes: null, general_email: null, general_phone: null,
  contacts: [NOA, AVI, RINA], leads: LEADS, excluded: [],
  markets: { india: { status: 'exploring', fit: 'fit', note: 'Tender in Q1', source_url: 'https://example.com/tender', checked_at: null } },
};
const TASKS = [
  { id: 50, company_id: 7, description: 'Send the partners deck', assignee_id: 'u1', assignee: { id: 'u1', display_name: 'Shir' }, due_date: '2020-01-01', done: false,
    is_client_commitment: true },
  { id: 51, company_id: 7, description: 'Old task', assignee_id: 'u1', assignee: null, due_date: null, done: true, is_client_commitment: false },
];
const ACTIVITIES = [
  { id: 90, company_id: 7, lead_id: null, contact_id: 5, channel: 'whatsapp', direction: 'inbound', summary: 'Thanks, good timing.', occurred_at: '2026-12-03T09:00:00+00:00',
    via_agent: false, contact: { id: 5, full_name: 'Noa Levi' }, user: { id: 'u1', display_name: 'Shir' } },
  { id: 89, company_id: 7, lead_id: 12, contact_id: null, channel: 'note', direction: 'internal', summary: 'stage: approach → meeting', occurred_at: '2026-12-02T09:00:00+00:00',
    via_agent: false, contact: null, user: { id: 'u1', display_name: 'Shir' } },
];
type Table = 'companies' | 'tasks' | 'activities' | 'contacts' | 'leads' | 'profiles';
const answers = (changes: Partial<Record<Table, FakeAnswer>> = {}) => answerTables<Table>({
  companies: ok(COMPANY), tasks: ok(TASKS), activities: ok(ACTIVITIES), contacts: ok(NOA), leads: ok({ id: 33 }),
  profiles: ok([{ id: 'u1', display_name: 'Shir' }, { id: 'u2', display_name: 'Dana' }]), ...changes,
});

function renderPage(route = '/companies/7', language: 'en' | 'he' = 'en') {
  return renderWithProviders(
    <Routes>
      <Route path="/companies" element={<p>The companies list</p>} />
      <Route path="/companies/:id" element={<CompanyPage />} />
    </Routes>,
    { route, language },
  );
}
const ready = () => screen.findByRole('heading', { level: 1, name: 'AquaPure Systems' });

describe('CompanyPage', () => {
  it('shows a skeleton while the company loads', () => {
    answers();
    renderPage();
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeInTheDocument();
  });

  it('shows the brief, and a part changed by a person is saved with the rest and without the mark of the agent (R-CO-27)', async () => {
    const user = userEvent.setup();
    const { companies } = answers({ companies: ok({ ...COMPANY, brief: { abroad: 'yes', abroad_note: 'Spain', abroad_url: 'https://a.example', via_agent: true } }) });
    renderPage();
    await ready();
    expect(screen.getByText('Written by an agent')).toBeInTheDocument();
    expect(screen.getByText('Spain')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Source' })).toHaveAttribute('href', 'https://a.example');
    await user.click(screen.getByRole('button', { name: /^Edit: What it is worth/ }));
    await user.type(screen.getByRole('textbox', { name: 'Edit: What it is worth' }), '5M{Enter}');
    await waitFor(() => expect(companies.flatMap((query) => query.calls)).toContainEqual(
      ['update', { brief: { abroad: 'yes', abroad_note: 'Spain', abroad_url: 'https://a.example', worth: '5M' } }]));
  });

  it('says so when there is no such company or the address is not a number', async () => {
    answers({ companies: ok(null) });
    const first = renderPage('/companies/404');
    expect(await screen.findByRole('link', { name: 'Back to companies' })).toHaveAttribute('href', '/companies');
    first.unmount();
    renderPage('/companies/abc');
    expect(screen.getAllByText('Company not found').length).toBeGreaterThan(0);
  });

  it('shows the error with a retry when the company cannot be read', async () => {
    answers({ companies: failed('permission denied for table companies') });
    renderPage();
    expect(await screen.findByText('permission denied for table companies')).toBeInTheDocument();
  });

  it('shows the company, its leads, people, details, markets, tasks and timeline', async () => {
    const { companies, tasks, activities } = answers();
    renderPage();
    await ready();
    expect(companies[0]?.calls).toContainEqual(['eq', 'id', 7]);
    expect(tasks[0]?.calls).toContainEqual(['eq', 'company_id', 7]);
    expect(activities[0]?.calls).toContainEqual(['eq', 'company_id', 7]);
    const india = screen.getByRole('link', { name: /India entry/ });
    expect(india).toHaveAttribute('href', '/leads/12');
    expect(india).toHaveTextContent('Meeting');
    expect(india).toHaveTextContent('US$45,000 · Retainer');
    const tender = screen.getByRole('link', { name: /Water-treatment tender/ });
    expect(tender).toHaveAttribute('href', '/leads/4');
    expect(tender).toHaveTextContent('To review');
    expect(tender).not.toHaveTextContent('US$');

    const rail = within(screen.getByRole('complementary', { name: 'People, details and markets' }));
    expect(rail.getByText('Noa Levi')).toBeInTheDocument();
    expect(rail.getByText(/^Role checked /)).toBeInTheDocument();
    expect(rail.getByText('Role not checked')).toBeInTheDocument();
    expect(rail.getByRole('link', { name: 'Write an e-mail to Noa Levi' })).toHaveAttribute('href', 'mailto:noa@aquapure.example');
    expect(rail.getByText('210 · Medium')).toBeInTheDocument();
    expect(rail.getByText('US$1,000,000–US$5,000,000')).toBeInTheDocument();
    expect(rail.getByText('AquaPure Ltd')).toBeInTheDocument();
    const suggested = within(rail.getByRole('list', { name: 'Suggested' }));
    expect(suggested.getByText('Rina Tal')).toBeInTheDocument();
    expect(rail.getAllByText('Noa Levi')).toHaveLength(1);
    expect(rail.getByRole('button', { name: /^Edit market: India/ })).toHaveTextContent('Exploring · Tender in Q1');

    await userEvent.click(screen.getByRole('tab', { name: /^Tasks/ }));
    const openTasks = within(await screen.findByRole('list', { name: 'Open tasks' }));
    expect(openTasks.getByText('Send the partners deck')).toBeInTheDocument();
    expect(openTasks.getByText('Overdue')).toBeInTheDocument();
    expect(openTasks.getByText(/Shir/)).toBeInTheDocument();
    expect(openTasks.queryByText('Old task')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: /^Activity/ }));
    const timeline = within(await screen.findByRole('list', { name: 'Timeline' }));
    expect(timeline.getByText('WhatsApp · Incoming')).toBeInTheDocument();
    expect(timeline.getByText('Thanks, good timing.')).toBeInTheDocument();
    expect(timeline.getByText('Stage moved to Meeting')).toBeInTheDocument();
  });

  it('logs a call with the person it was with', async () => {
    const user = userEvent.setup();
    const { activities } = answers();
    renderPage();
    await ready();
    await user.click(screen.getByRole('textbox', { name: 'Log an activity' }));
    await user.click(screen.getByRole('radio', { name: 'Call' }));
    expect(within(screen.getByRole('combobox', { name: 'With whom' })).queryByRole('option', { name: 'Rina Tal' })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'With whom' }), 'Noa Levi');
    await user.type(screen.getByRole('textbox', { name: 'Log an activity' }), 'Asked for references');
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(activities.some((query) => query.argsOf('insert'))).toBe(true));
    expect(activities.find((query) => query.argsOf('insert'))?.argsOf('insert')?.[0]).toMatchObject({
      company_id: 7, lead_id: null, contact_id: 5, channel: 'phone', direction: 'outbound', summary: 'Asked for references',
    });
    expect(await screen.findByText('Saved to the timeline')).toBeInTheDocument();
  });

  it('adds a task from the composer and refuses a text that is too long', async () => {
    const user = userEvent.setup();
    const { tasks } = answers();
    renderPage();
    await ready();
    const box = screen.getByRole('textbox', { name: 'Log an activity' });
    await user.click(box);
    await user.click(screen.getByRole('radio', { name: 'Task' }));
    await user.click(box);
    await user.paste('x'.repeat(501));
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    expect(await screen.findByText('What needs doing can be at most 500 characters.')).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, 'Call the distributor');
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(tasks.some((query) => query.argsOf('insert'))).toBe(true));
    expect(tasks.find((query) => query.argsOf('insert'))?.argsOf('insert')?.[0]).toMatchObject({ company_id: 7, description: 'Call the distributor', assignee_id: 'u1' });
  });

  it('adds a task for someone else from the T key', async () => {
    const user = userEvent.setup();
    const { tasks } = answers();
    renderPage();
    await ready();
    await user.keyboard('2');
    await user.keyboard('t');
    const form = within(screen.getByRole('dialog', { name: 'New task' }));
    await user.type(form.getByRole('textbox', { name: /^What needs doing/ }), ' Ask for the tender documents ');
    expect(form.getByRole('combobox', { name: /^Assignee/ })).toHaveValue('u1');
    await user.selectOptions(form.getByRole('combobox', { name: /^Assignee/ }), 'Dana');
    await user.click(form.getByRole('checkbox', { name: /The client owes us this/ }));
    await user.click(form.getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(tasks.some((query) => query.argsOf('insert'))).toBe(true));
    expect(tasks.find((query) => query.argsOf('insert'))?.argsOf('insert')?.[0]).toEqual({
      company_id: 7, lead_id: null, description: 'Ask for the tender documents', assignee_id: 'u2', due_date: null, is_client_commitment: true,
    });
  });

  it('marks a task done', async () => {
    const user = userEvent.setup();
    const { tasks } = answers();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: /^Tasks/ }));
    await user.click(await screen.findByRole('checkbox', { name: 'Mark as done: Send the partners deck' }));
    await waitFor(() => expect(tasks.some((query) => query.argsOf('update'))).toBe(true));
    expect(tasks.find((query) => query.argsOf('update'))?.calls.slice(0, 2)).toEqual([['update', { done: true }], ['eq', 'id', 50]]);
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('adds a contact, and asks for a source when the role is marked as checked', async () => {
    const user = userEvent.setup();
    const { contacts } = answers();
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Add a contact' }));
    const panel = within(screen.getByRole('complementary', { name: 'New contact' }));
    await user.click(panel.getByRole('button', { name: 'Add a contact' }));
    expect(panel.getByText('This field is required')).toBeInTheDocument();
    await user.type(panel.getByRole('textbox', { name: /^Full name/ }), 'Dana Cohen');
    await user.click(panel.getByRole('checkbox', { name: 'The role was checked' }));
    await user.click(panel.getByRole('button', { name: 'Add a contact' }));
    expect(await panel.findByText('A role check needs a source: where you saw it.')).toBeInTheDocument();
    expect(contacts.some((query) => query.argsOf('insert'))).toBe(false);
    await user.type(panel.getByRole('textbox', { name: 'Source of the role check' }), 'linkedin.com/in/dana');
    await user.click(panel.getByRole('button', { name: 'Add a contact' }));
    await waitFor(() => expect(contacts.some((query) => query.argsOf('insert'))).toBe(true));
    expect(contacts.find((query) => query.argsOf('insert'))?.argsOf('insert')?.[0]).toMatchObject({
      company_id: 7, full_name: 'Dana Cohen', department: 'sales', preferred_language: 'he', verified: true, verified_source: 'linkedin.com/in/dana',
    });
  });

  it('edits and deletes a contact from its menu', async () => {
    const user = userEvent.setup();
    const { contacts } = answers();
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Actions for Avi Mor' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const panel = within(screen.getByRole('complementary', { name: 'Edit Avi Mor' }));
    const title = panel.getByRole('textbox', { name: 'Job title' });
    await user.clear(title);
    await user.type(title, 'Chairman');
    await user.click(panel.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(contacts.some((query) => query.argsOf('update'))).toBe(true));
    const update = contacts.find((query) => query.argsOf('update'));
    expect(update?.argsOf('update')?.[0]).toMatchObject({ full_name: 'Avi Mor', job_title: 'Chairman', verified: false, verified_source: null });
    expect(update?.calls).toContainEqual(['eq', 'id', 6]);

    await user.click(screen.getByRole('button', { name: 'Actions for Avi Mor' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete Avi Mor?' })).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(contacts.some((query) => query.argsOf('delete'))).toBe(true));
    expect(contacts.find((query) => query.argsOf('delete'))?.calls).toContainEqual(['eq', 'id', 6]);
  });

  it('records "role checked today" with its source', async () => {
    const user = userEvent.setup();
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: { ...AVI, verified: true }, error: null });
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Actions for Avi Mor' }));
    await user.click(screen.getByRole('menuitem', { name: 'Role checked today' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Confirm the role of Avi Mor' }));
    await user.type(dialog.getByRole('textbox', { name: 'Source of the role check' }), ' aquapure.example/team ');
    await user.click(dialog.getByRole('button', { name: 'Role checked' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('check_contact_role', { p_contact_id: 6, p_source: 'aquapure.example/team' }));
    expect(await screen.findByText('The role of Avi Mor was checked today')).toBeInTheDocument();
  });

  it('marks a person as opted out with a reason, and shows the mark on one who is', async () => {
    const user = userEvent.setup();
    answers({ companies: ok({ ...COMPANY, contacts: [NOA, { ...AVI, opted_out_at: '2026-12-05T08:00:00+00:00' }, RINA] }) });
    fakeSupabase.rpc.mockResolvedValue({ data: { ...NOA, opted_out_at: '2026-12-14T08:00:00+00:00' }, error: null });
    renderPage();
    await ready();
    expect(screen.getByText(/^Opted out /)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Actions for Avi Mor' }));
    expect(screen.queryByRole('menuitem', { name: 'Opted out' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Actions for Noa Levi' }));
    await user.click(screen.getByRole('menuitem', { name: 'Opted out' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Noa Levi asked not to be contacted' }));
    await user.type(dialog.getByLabelText(/^Reason/), 'Replied STOP');
    await user.click(dialog.getByRole('button', { name: 'Mark as opted out' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('opt_out_contact', { p_contact_id: 5, p_reason: 'Replied STOP' }));
  });

  it('confirms a suggested person, or dismisses one with a reason', async () => {
    const user = userEvent.setup();
    const { contacts } = answers({ contacts: ok({ ...RINA, status: 'confirmed' }) });
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Confirm Rina Tal as a contact' }));
    await waitFor(() => expect(contacts.some((query) => query.argsOf('update'))).toBe(true));
    const confirm = contacts.find((query) => query.argsOf('update'));
    expect(confirm?.calls.slice(0, 3)).toEqual([['update', { status: 'confirmed', department: 'other' }], ['eq', 'id', 8], ['eq', 'status', 'suggested']]);
    expect(await screen.findByText('Rina Tal is now a contact')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dismiss Rina Tal' }));
    await user.click(screen.getByRole('menuitem', { name: 'Wrong or outdated' }));
    await waitFor(() => expect(contacts.filter((query) => query.argsOf('update'))).toHaveLength(2));
    expect(contacts.filter((query) => query.argsOf('update'))[1]?.argsOf('update')?.[0]).toEqual({ status: 'dismissed', dismiss_reason: 'wrong_or_outdated' });
    expect(await screen.findByText('Rina Tal was dismissed')).toBeInTheDocument();
  });

  it('says so when confirming a suggested person is refused', async () => {
    const user = userEvent.setup();
    answers({ contacts: failed('violates check constraint "contacts_department"') });
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Confirm Rina Tal as a contact' }));
    expect(await screen.findByText('The change was not saved. Try again.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss Rina Tal' }));
    await user.click(screen.getByRole('menuitem', { name: 'Not relevant' }));
    await waitFor(() => expect(screen.getAllByText('The change was not saved. Try again.').length).toBeGreaterThan(1));
  });

  it('edits the size, the revenue and the other names in place, and refuses what is not a range', async () => {
    const user = userEvent.setup();
    const { companies } = answers();
    renderPage();
    await ready();
    const updates = () => companies.flatMap((query) => query.argsOf('update') ?? []);
    await user.click(screen.getByRole('button', { name: /^Edit: Employees/ }));
    const employees = screen.getByRole('textbox', { name: 'Edit: Employees' });
    await user.clear(employees);
    await user.type(employees, '200–500{Enter}');
    await waitFor(() => expect(updates()).toEqual([{ employees_min: 200, employees_max: 500 }]));
    await user.click(screen.getByRole('button', { name: /^Edit: Annual revenue/ }));
    const revenue = screen.getByRole('textbox', { name: /^Edit: Annual revenue/ });
    await user.clear(revenue);
    await user.type(revenue, '500-100{Enter}');
    expect(await screen.findByText('Enter a whole number, or a range such as 50–200.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Edit: Annual revenue/ }));
    await user.clear(screen.getByRole('textbox', { name: /^Edit: Annual revenue/ }));
    await user.keyboard('{Enter}');
    await waitFor(() => expect(updates()).toHaveLength(2));
    expect(updates()[1]).toEqual({ revenue_usd_min: null, revenue_usd_max: null });
    await user.click(screen.getByRole('button', { name: /^Edit: Other names/ }));
    const names = screen.getByRole('textbox', { name: 'Edit: Other names' });
    await user.clear(names);
    await user.type(names, 'AquaPure Ltd, Aqua Pure , AquaPure Ltd,{Enter}');
    await waitFor(() => expect(updates()).toHaveLength(3));
    expect(updates()[2]).toEqual({ other_names: ['AquaPure Ltd', 'Aqua Pure'] });
  });

  it('edits a detail in place and refuses an empty name', async () => {
    const user = userEvent.setup();
    const { companies } = answers();
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: /^Edit: Sector/ }));
    const sector = screen.getByRole('textbox', { name: 'Edit: Sector' });
    await user.clear(sector);
    await user.type(sector, 'Water tech{Enter}');
    await waitFor(() => expect(companies.some((query) => query.argsOf('update'))).toBe(true));
    expect(companies.find((query) => query.argsOf('update'))?.calls.slice(0, 2)).toEqual([['update', { industry: 'Water tech' }], ['eq', 'id', 7]]);

    const updatesBefore = companies.filter((query) => query.argsOf('update')).length;
    await user.click(screen.getByRole('button', { name: /^Edit: Name/ }));
    await user.clear(screen.getByRole('textbox', { name: 'Edit: Name' }));
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Name cannot be empty.')).toBeInTheDocument();
    expect(companies.filter((query) => query.argsOf('update'))).toHaveLength(updatesBefore);
  });

  it('names the empty fields behind one button, and shows them when asked', async () => {
    const user = userEvent.setup();
    answers();
    renderPage();
    await ready();
    expect(screen.queryByRole('button', { name: /^Edit: Registry no/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /more fields?$/ }));
    expect(screen.getByRole('button', { name: /^Edit: Registry no/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hide empty fields' }));
    expect(screen.queryByRole('button', { name: /^Edit: Registry no/ })).not.toBeInTheDocument();
  });

  it('adds a lead, a meeting or a task from the one Add menu', async () => {
    const user = userEvent.setup();
    answers({ contacts: ok([NOA, AVI]) });
    renderPage();
    await ready();
    for (const [item, dialog] of [['Lead', 'New lead'], ['Meeting', 'Schedule a meeting'], ['Task', 'New task']] as const) {
      await user.click(screen.getByRole('button', { name: 'Add' }));
      await user.click(screen.getByRole('menuitem', { name: new RegExp(`^${item}`) }));
      await user.click(within(await screen.findByRole('dialog', { name: dialog })).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }
  });

  it('edits what is known about a market, keeping the other markets', async () => {
    const user = userEvent.setup();
    const { companies } = answers();
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: /^Edit market: Japan/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Market: Japan' }));
    await user.selectOptions(dialog.getByRole('combobox', { name: 'Activity in the market' }), 'Has a distributor');
    await user.selectOptions(dialog.getByRole('combobox', { name: 'Fit for YMT' }), 'Possible');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(companies.some((query) => query.argsOf('update'))).toBe(true));
    expect(companies.find((query) => query.argsOf('update'))?.argsOf('update')?.[0]).toEqual({
      markets: {
        india: COMPANY.markets.india,
        japan: { status: 'distributor', fit: 'possible', note: null, source_url: null, checked_at: expect.any(String) },
      },
    });
  });

  it('adds a lead by hand: the business need and the country are required, then the lead page opens', async () => {
    const user = userEvent.setup();
    const { leads } = answers();
    renderWithProviders(
      <Routes>
        <Route path="/companies/:id" element={<CompanyPage />} />
        <Route path="/leads/:id" element={<p>The lead page</p>} />
      </Routes>,
      { route: '/companies/7' },
    );
    await ready();
    await user.keyboard('n');
    const dialog = within(screen.getByRole('dialog', { name: 'New lead' }));
    await user.click(await dialog.findByRole('button', { name: 'Add the lead' }));
    expect(dialog.getAllByText('This field is required').length).toBeGreaterThan(0);
    expect(leads).toHaveLength(0);
    await user.type(dialog.getByRole('textbox', { name: /^Business need/ }), 'A distributor in Japan');
    await user.type(dialog.getByRole('textbox', { name: /^Target country/ }), 'Japan');
    await user.selectOptions(dialog.getByRole('combobox', { name: /^Kind of need/ }), 'Sourcing');
    await user.selectOptions(dialog.getByRole('combobox', { name: /^Model/ }), 'Commission');
    await user.type(dialog.getByRole('spinbutton', { name: /^Expected value/ }), '12000');
    await user.click(dialog.getByRole('button', { name: 'Add the lead' }));
    expect(await screen.findByText('The lead page')).toBeInTheDocument();
    expect(leads.find((query) => query.argsOf('insert'))?.argsOf('insert')?.[0]).toEqual({
      company_id: 7, origin: 'manual', status: 'open', stage: 'approach', business_need: 'A distributor in Japan', target_country: 'Japan',
      need_type: 'sourcing', deal_model: 'commission', expected_value_usd: 12000,
    });
    // Many typed fields: under a loaded machine this takes longer than the default 5 seconds.
  }, 15_000);

  it('deletes the company after a confirmation and goes back to the list', async () => {
    const user = userEvent.setup();
    const { companies } = answers();
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete company' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete AquaPure Systems?' })).getByRole('button', { name: 'Delete company' }));
    expect(await screen.findByText('The companies list')).toBeInTheDocument();
    expect(companies.find((query) => query.argsOf('delete'))?.calls).toEqual([['delete'], ['eq', 'id', 7]]);
  });

  it('renders in Hebrew', async () => {
    answers();
    renderPage('/companies/7', 'he');
    await ready();
    expect(screen.getByRole('tab', { name: /פעילות/ })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'אנשים, פרטים ושווקים' })).toBeInTheDocument();
    expect(await screen.findByText('WhatsApp · נכנס')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'עריכת שוק: הודו' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'הצעות' })).toBeInTheDocument();
  });
});
