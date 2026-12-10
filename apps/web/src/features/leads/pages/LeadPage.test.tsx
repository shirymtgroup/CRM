import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok, type FakeAnswer } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { LeadPage } from './LeadPage.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

const SHIR = { id: 'u1', display_name: 'Shir' };
const ACTIVITIES = [
  { id: 90, company_id: 7, lead_id: 12, contact_id: 5, channel: 'phone', direction: 'outbound', summary: 'Asked for partner examples.', occurred_at: '2026-12-03T09:00:00+00:00',
    via_agent: false, contact: { id: 5, full_name: 'Noa Levi' }, user: SHIR },
  { id: 89, company_id: 7, lead_id: 12, contact_id: null, channel: 'note', direction: 'internal', summary: 'stage: approach → meeting', occurred_at: '2026-12-02T09:00:00+00:00',
    via_agent: false, contact: null, user: SHIR },
];
const LEAD = {
  id: 12, company_id: 7, status: 'open', stage: 'meeting', origin: 'research', business_need: 'A distributor in India', target_country: 'India',
  need_type: 'market_entry_distribution', deal_model: 'retainer', expected_value_usd: 45000, actual_revenue_usd: 0, owner_id: 'u1', via_agent: true,
  close_reason: null, close_note: null, closed_at: null, created_at: '2026-11-25T09:00:00+00:00', decided_at: '2026-11-26T09:00:00+00:00',
  stage_changed_at: '2026-12-02T09:00:00+00:00', last_activity_at: '2026-12-03T09:00:00+00:00', replied_at: null,
  company: { id: 7, name: 'AquaPure Systems', industry: 'Water', country: 'Israel', is_client: false },
  owner: SHIR,
  drafts: [
    { id: 1, kind: 'first_approach', status: 'sent', sent_at: '2026-11-27T09:00:00+00:00' },
    { id: 2, kind: 'approach_followup', status: 'sent', sent_at: '2026-12-01T09:00:00+00:00' },
    { id: 3, kind: 'approach_followup', status: 'pending', sent_at: null },
  ],
};
const LOST = { ...LEAD, status: 'lost', close_reason: 'no_answer', close_note: 'Three tries', closed_at: '2026-12-06T09:00:00+00:00' };
const CONTACTS = [{ id: 5, company_id: 7, full_name: 'Noa Levi', job_title: 'VP Sales', status: 'confirmed' }];
const TASKS = [{ id: 50, company_id: 7, description: 'Send the partners deck', assignee_id: 'u1', assignee: SHIR, due_date: null, done: false, is_client_commitment: false }];

type Table = 'leads' | 'contacts' | 'tasks' | 'activities' | 'profiles';
const answers = (changes: Partial<Record<Table, FakeAnswer>> = {}) => answerTables<Table>({
  leads: ok(LEAD), contacts: ok(CONTACTS), tasks: ok(TASKS), activities: ok(ACTIVITIES), profiles: ok([SHIR]), ...changes,
});

function renderPage(route = '/leads/12', language: 'en' | 'he' = 'en') {
  return renderWithProviders(<Routes><Route path="/leads/:id" element={<LeadPage />} /></Routes>, { route, language });
}
const ready = (name = 'A distributor in India') => screen.findByRole('heading', { level: 2, name });
const updates = (queries: { argsOf: (method: 'update') => unknown[] | undefined }[]) => queries.flatMap((query) => query.argsOf('update') ?? []);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T09:00:00+00:00'));
});
afterEach(() => vi.useRealTimers());

describe('LeadPage', () => {
  it('shows a skeleton while the lead loads', () => {
    answers();
    renderPage();
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeInTheDocument();
  });

  it('says so when there is no such lead or the address is not a lead, and shows what the database reports', async () => {
    answers({ leads: ok(null) });
    const first = renderPage('/leads/404');
    expect(await screen.findByRole('link', { name: 'Back to the lead flow' })).toHaveAttribute('href', '/flow');
    expect(screen.getAllByText('Lead not found').length).toBeGreaterThan(0);
    first.unmount();
    const second = renderPage('/leads/abc');
    expect(screen.getAllByText('Lead not found').length).toBeGreaterThan(0);
    second.unmount();
    answers({ leads: failed('permission denied for table leads') });
    renderPage();
    expect(await screen.findByText('permission denied for table leads')).toBeInTheDocument();
  });

  it('shows the lead: company, stages with dates, next step, money, timeline, tasks, follow-ups and people', async () => {
    const { leads, contacts, tasks } = answers();
    renderPage();
    await ready();
    expect(leads[0]?.calls).toContainEqual(['eq', 'id', 12]);
    expect(screen.getAllByRole('link', { name: 'AquaPure Systems' }).at(-1)).toHaveAttribute('href', '/companies/7');
    expect(screen.getByText('Days at this stage: 8')).toBeInTheDocument();
    expect(screen.queryByText(/^Stale/)).not.toBeInTheDocument();

    const stages = within(screen.getByRole('list', { name: 'Lead stage' })).getAllByRole('listitem');
    expect(stages.map((stage) => stage.textContent)).toEqual([
      expect.stringMatching(/^Approachdone26\/11\/2026$/), expect.stringMatching(/^Meetingcurrent stage02\/12\/2026$/), 'Quotenot reachedNot yet',
    ]);
    expect(stages[1]).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('heading', { name: 'Bring the lead to Quote' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit: Expected value (USD)' })).toHaveTextContent('US$45,000');
    expect(screen.getByRole('button', { name: 'Edit: Model' })).toHaveTextContent('Retainer');

    const timeline = within(await screen.findByRole('list', { name: 'Lead activity' }));
    expect(timeline.getByText('Call · Outgoing')).toBeInTheDocument();
    expect(timeline.getByText('Stage moved to Meeting')).toBeInTheDocument();
    expect(await screen.findByText('Send the partners deck')).toBeInTheDocument();
    expect(contacts[0]?.calls).toContainEqual(['eq', 'company_id', 7]);
    expect(tasks[0]?.calls).toContainEqual(['eq', 'company_id', 7]);
    const rail = within(screen.getByRole('complementary', { name: 'Lead details and people' }));
    expect(rail.getByText('1 / 3')).toBeInTheDocument();
    expect(rail.getByText('Market entry and distribution')).toBeInTheDocument();
    expect(rail.getByText('Research')).toBeInTheDocument();
    expect(await rail.findByText('VP Sales')).toBeInTheDocument();
    expect(rail.getByRole('link', { name: 'All people of the company' })).toHaveAttribute('href', '/companies/7');
  });

  it('marks a lead without activity for two weeks as stale', async () => {
    answers({ leads: ok({ ...LEAD, last_activity_at: '2026-11-24T09:00:00+00:00' }) });
    renderPage();
    await ready();
    expect(screen.getByText('Stale: no activity for 16 days')).toBeInTheDocument();
  });

  it('shows a lead still in review with its status and the way to Review, without stages or money', async () => {
    const { leads } = answers({ leads: ok({ ...LEAD, status: 'needs_review', stage: null, decided_at: null, stage_changed_at: null }) });
    renderPage();
    await ready();
    expect(screen.getByText('This lead is not in the flow yet: To review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Review' })).toHaveAttribute('href', '/review');
    expect(screen.queryByRole('list', { name: 'Lead stage' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit: Expected value (USD)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close as lost' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reopen' })).not.toBeInTheDocument();
    expect(updates(leads)).toEqual([]);
  });

  it('moves the lead to another stage after a confirmation, with an undo', async () => {
    const user = userEvent.setup();
    const { leads } = answers();
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: /^Approach/ }));
    await user.click(within(screen.getByRole('dialog', { name: 'Move to Approach?' })).getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(updates(leads)).toEqual([{ stage: 'approach' }]));
    expect(leads.find((query) => query.argsOf('update'))?.calls).toContainEqual(['eq', 'status', 'open']);
    expect(await screen.findByText('Moved to Approach')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(updates(leads)).toEqual([{ stage: 'approach' }, { stage: 'meeting' }]));
  });

  it('moves to the next stage with the ] key and from the next-step button', async () => {
    const user = userEvent.setup();
    const { leads } = answers();
    renderPage();
    await ready();
    await user.keyboard(']');
    await user.click(within(screen.getByRole('dialog', { name: 'Move to Quote?' })).getByRole('button', { name: 'Cancel' }));
    expect(updates(leads)).toEqual([]);
    await user.click(screen.getByRole('button', { name: /^Move to Quote/ }));
    await user.click(within(screen.getByRole('dialog', { name: 'Move to Quote?' })).getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(updates(leads)).toEqual([{ stage: 'quote' }]));
  });

  it('says so when a stage move is refused', async () => {
    const user = userEvent.setup();
    answers({ leads: ok(LEAD) });
    renderPage();
    await ready();
    answers({ leads: ok(null), contacts: ok(CONTACTS), tasks: ok(TASKS), activities: ok(ACTIVITIES) });
    await user.keyboard('[[');
    await user.click(within(screen.getByRole('dialog', { name: 'Move to Approach?' })).getByRole('button', { name: 'Move' }));
    expect(await screen.findByText('The change was not saved. Try again.')).toBeInTheDocument();
  });

  it('at the last stage, the next step is closing', async () => {
    answers({ leads: ok({ ...LEAD, stage: 'quote' }) });
    renderPage();
    await ready();
    expect(screen.getByRole('heading', { name: 'Close the lead' })).toBeInTheDocument();
  });

  it('closes as lost with a reason through the database, "do not suggest again" on by default', async () => {
    const user = userEvent.setup();
    const { leads } = answers();
    fakeSupabase.rpc.mockResolvedValue({ data: { ...LEAD, status: 'lost' }, error: null });
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Close as lost' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Close AquaPure Systems' }));
    await user.click(dialog.getByRole('button', { name: 'Close the lead' }));
    expect(dialog.getByText('Closing without a deal needs a reason.')).toBeInTheDocument();
    expect(dialog.getByRole('checkbox')).toBeChecked();
    await user.selectOptions(dialog.getByRole('combobox', { name: /^Reason/ }), 'No answer');
    await user.type(dialog.getByRole('textbox', { name: /^Note/ }), 'Three tries');
    await user.click(dialog.getByRole('button', { name: 'Close the lead' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('close_lead', {
      p_lead_id: 12, p_outcome: 'lost', p_reason: 'no_answer', p_dont_suggest: true, p_note: 'Three tries',
    }));
    expect(await screen.findByText('AquaPure Systems was closed')).toBeInTheDocument();
    expect(updates(leads)).toEqual([]);
  });

  it('marks as won after a confirmation, from the button or the W key', async () => {
    const user = userEvent.setup();
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: { ...LEAD, status: 'won' }, error: null });
    renderPage();
    await ready();
    await user.keyboard('w');
    await user.click(within(screen.getByRole('dialog', { name: 'Mark the lead as won?' })).getByRole('button', { name: 'Cancel' }));
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
    await user.click(screen.getAllByRole('button', { name: /^Mark as won/ })[0] as HTMLElement);
    await user.click(within(screen.getByRole('dialog', { name: 'Mark the lead as won?' })).getByRole('button', { name: 'Mark as won' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('close_lead', { p_lead_id: 12, p_outcome: 'won' }));
    expect(await screen.findByText('The lead was won')).toBeInTheDocument();
  });

  it('says so when closing as won is refused', async () => {
    const user = userEvent.setup();
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Only an open lead can be closed.' } });
    renderPage();
    await ready();
    await user.keyboard('w');
    await user.click(within(screen.getByRole('dialog', { name: 'Mark the lead as won?' })).getByRole('button', { name: 'Mark as won' }));
    expect(await screen.findByText('The change was not saved. Try again.')).toBeInTheDocument();
  });

  it('shows a lost lead with its reason and reopens it through the database', async () => {
    const user = userEvent.setup();
    answers({ leads: ok(LOST) });
    fakeSupabase.rpc.mockResolvedValue({ data: LEAD, error: null });
    renderPage();
    await ready();
    expect(screen.getByRole('heading', { name: 'Closed without a deal: No answer' })).toBeInTheDocument();
    expect(screen.getByText('Three tries')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close as lost' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Lead stage' })).queryByRole('button')).not.toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Lead stage' })).getByText('closed here without a deal')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('reopen_lead', { p_lead_id: 12 }));
    expect(await screen.findByText('The lead is open again')).toBeInTheDocument();
  });

  it('shows a won lead with every stage done, and says so when reopening is refused', async () => {
    const user = userEvent.setup();
    answers({ leads: ok({ ...LEAD, status: 'won', closed_at: '2026-12-06T09:00:00+00:00' }) });
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'no' } });
    renderPage();
    await ready();
    expect(screen.getByRole('heading', { name: 'Won' })).toBeInTheDocument();
    expect(screen.getByText('Closed on 06/12/2026')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Lead stage' })).getAllByText('done')).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    expect(await screen.findByText('The change was not saved. Try again.')).toBeInTheDocument();
  });

  it('edits the money and the model in place, and refuses what is not an amount or an empty need', async () => {
    const user = userEvent.setup();
    const { leads } = answers();
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit: Expected value (USD)' }));
    const field = screen.getByRole('spinbutton', { name: 'Edit: Expected value (USD)' });
    await user.clear(field);
    await user.type(field, '60000{Enter}');
    await waitFor(() => expect(updates(leads)).toEqual([{ expected_value_usd: 60000 }]));
    await user.click(screen.getByRole('button', { name: 'Edit: Actual revenue (USD)' }));
    await user.type(screen.getByRole('spinbutton', { name: 'Edit: Actual revenue (USD)' }), '1200{Enter}');
    await waitFor(() => expect(updates(leads)).toHaveLength(2));
    expect(updates(leads)[1]).toEqual({ actual_revenue_usd: 1200 });
    await user.click(screen.getByRole('button', { name: 'Edit: Model' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Edit: Model' }), 'Commission');
    await user.click(screen.getByRole('heading', { level: 2, name: 'A distributor in India' }));
    await waitFor(() => expect(updates(leads)).toHaveLength(3));
    expect(updates(leads)[2]).toEqual({ deal_model: 'commission' });
    await user.click(screen.getByRole('button', { name: 'Edit: Business need' }));
    await user.clear(screen.getByRole('textbox', { name: 'Edit: Business need' }));
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(await screen.findByText('A lead needs a business need.')).toBeInTheDocument();
    expect(updates(leads)).toHaveLength(3);
  });

  it('logs an activity on the lead', async () => {
    const user = userEvent.setup();
    const { activities } = answers();
    renderPage();
    await ready();
    await user.type(screen.getByRole('textbox', { name: 'Log an activity' }), 'Sent the proposal draft');
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(activities.some((query) => query.argsOf('insert'))).toBe(true));
    const insert = activities.find((query) => query.argsOf('insert'));
    expect(insert?.argsOf('insert')?.[0]).toMatchObject({ company_id: 7, lead_id: 12, channel: 'note', direction: 'internal', summary: 'Sent the proposal draft' });
  });

  it('renders in Hebrew', async () => {
    answers();
    renderPage('/leads/12', 'he');
    await ready();
    expect(screen.getByRole('button', { name: 'סגירה בלי עסקה' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'שלב הליד' })).getByText('פגישה')).toBeInTheDocument();
    expect(await screen.findByText('השלב שונה ל"פגישה"')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'פרטי הליד ואנשים' })).toBeInTheDocument();
  });
});
