import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok, type FakeAnswer } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { answerMeetings, meetingRow } from '@/test/meetings.ts';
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
  reason_to_act: 'They opened a Mumbai office in October.', proposed_service: null, evidence_date: '2026-11-01', evidence_quote: 'We are looking for a distribution partner in western India.',
  evidence_check: 'confirmed', verdict: 'match', verdict_reason: null, trigger_kind: 'distributor_search', trigger_live: null, trigger_checked_at: null,
  subsector_fit: 'priority', service_code: 'IL-1', originator: 'agent:IN-WATER', defer_until: null, decision_reason: null, decision_note: null, opened_at: null,
  flags: [], unknowns: ['revenue'], decider: SHIR,
  source: { id: 3, url: 'https://aquapure.example/news', title: 'News', published_on: '2026-11-01', kind: 'web' },
  template: { id: 2, code: 'IN-WATER', name: 'Water in India' }, version: { id: 4, version: 3, service_codes: ['IL-1'] },
  company: {
    // What the lead's next step is worked out from: the company's meetings and open tasks, and whether it is excluded.
    meetings: [{ id: 41, status: 'done', scheduled_at: '2026-12-03T10:00:00+00:00', created_at: '2026-12-01T09:00:00+00:00', lead_id: 12 }],
    tasks: [], outbound: [], excluded: [], general_email: null, general_phone: null,
    id: 7, name: 'AquaPure Systems', kind: 'company', industry: 'Water', country: 'Israel', is_client: false, sector: null, subsector: null, website: 'aquapure.example',
    employees_min: 50, employees_max: 200, revenue_usd_min: null, revenue_usd_max: null, israel_connection: 'hq_israel', export_proof: 'proven',
    markets: { india: { status: 'exploring', fit: 'fit', note: 'Office in Mumbai', source_url: null, checked_at: null } },
    contacts: [
      { id: 5, company_id: 7, lead_id: null, full_name: 'Noa Levi', job_title: 'VP Sales', status: 'confirmed', email: 'noa@aquapure.example', linkedin_url: null, phone: null,
        verified: true, verified_at: '2026-12-01T09:00:00+00:00', opted_out_at: null, source_quote: null, via_agent: false, created_at: '2026-11-20T09:00:00+00:00', department: 'sales' },
      { id: 6, company_id: 7, lead_id: 12, full_name: 'Dan Bar', job_title: 'CEO', status: 'suggested', email: null, linkedin_url: 'https://linkedin.com/in/danbar', phone: null,
        verified: false, verified_at: null, opted_out_at: null, source_quote: 'Dan Bar, CEO', via_agent: true, created_at: '2026-11-25T09:00:00+00:00', department: null },
    ],
    facts: [
      { id: 1, field: 'employees', value: '120', quote: 'We are 120 people.', checked_at: '2026-11-25T09:00:00+00:00', source: { url: 'https://aquapure.example/about', published_on: null } },
    ],
  },
  owner: SHIR,
  drafts: [
    { id: 1, kind: 'first_approach', status: 'sent', channel: 'email', contact_id: 5, created_at: '2026-11-26T10:00:00+00:00', sent_at: '2026-11-27T09:00:00+00:00' },
    { id: 2, kind: 'approach_followup', status: 'sent', channel: 'email', contact_id: 5, created_at: '2026-11-30T09:00:00+00:00', sent_at: '2026-12-01T09:00:00+00:00' },
    { id: 3, kind: 'approach_followup', status: 'pending', channel: 'email', contact_id: 5, created_at: '2026-12-08T09:00:00+00:00', sent_at: null },
  ],
};
/** The lead with other meetings, contacts or fields of its company. */
const withCompany = (company: Partial<typeof LEAD.company>, changes: Record<string, unknown> = {}) => ({ ...LEAD, ...changes, company: { ...LEAD.company, ...company } });
const LOST = { ...LEAD, status: 'lost', close_reason: 'no_answer', close_note: 'Three tries', closed_at: '2026-12-06T09:00:00+00:00' };
const OFFERINGS = [{ code: 'IL-1', line: 'IL', name_en: 'Market entry', name_he: 'כניסה לשוק', status: 'ready' }];
const CONTACTS = [{ id: 5, company_id: 7, full_name: 'Noa Levi', job_title: 'VP Sales', status: 'confirmed' }];
const TASKS = [{ id: 50, company_id: 7, description: 'Send the partners deck', assignee_id: 'u1', assignee: SHIR, due_date: null, done: false, is_client_commitment: false }];

type Table = 'settings' | 'leads' | 'contacts' | 'tasks' | 'activities' | 'profiles' | 'offerings' | 'meetings';
/** The lead has had its meeting. */
const HELD = meetingRow({ id: 41, status: 'done', scheduled_at: '2026-12-03T10:00:00+00:00', summary: 'They want a pilot.' });
const answers = (changes: Partial<Record<Table, FakeAnswer>> = {}) => answerTables<Table>({
  settings: ok([]), leads: ok(LEAD), contacts: ok(CONTACTS), tasks: ok(TASKS), activities: ok(ACTIVITIES), profiles: ok([SHIR]), offerings: ok(OFFERINGS), meetings: ok([HELD]), ...changes,
});

function renderPage(route = '/leads/12', language: 'en' | 'he' = 'en') {
  return renderWithProviders(<Routes><Route path="/leads/:id" element={<LeadPage />} /></Routes>, { route, language });
}
const ready = (name = 'A distributor in India') => screen.findByRole('heading', { level: 1, name });
/** Opens a menu of the page's header and takes one of its actions. */
async function choose(user: ReturnType<typeof userEvent.setup>, menu: string, item: string | RegExp) {
  await user.click(screen.getByRole('button', { name: menu }));
  await user.click(screen.getByRole('menuitem', { name: item }));
}
/** The calls of gate functions that change something; reading the settings is one too, but changes nothing. */
const writes = () => fakeSupabase.rpc.mock.calls.filter(([name]) => name !== 'outreach_settings');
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
    expect(screen.queryByText(/^Stale/)).not.toBeInTheDocument();

    const stages = within(screen.getByRole('list', { name: 'Lead stage' })).getAllByRole('listitem');
    expect(stages.map((stage) => stage.textContent)).toEqual([
      expect.stringMatching(/^Approachdone26\/11\/2026$/), expect.stringMatching(/^Meetingcurrent stage02\/12\/2026$/), 'Quotenot reachedNot yet',
    ]);
    expect(stages[1]).toHaveAttribute('aria-current', 'step');
    // The meeting was held: by the rules of the lead flow, closing is next.
    expect(await screen.findByRole('heading', { name: 'Close the deal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Edit: Expected value \(USD\)/ })).toHaveTextContent('US$45,000');
    expect(screen.getByRole('button', { name: /^Edit: Model/ })).toHaveTextContent('Retainer');

    const timeline = within(await screen.findByRole('list', { name: 'Lead activity' }));
    expect(timeline.getByText('Call · Outgoing')).toBeInTheDocument();
    expect(timeline.getByText('Stage moved to Meeting')).toBeInTheDocument();
    expect(await screen.findByText('Send the partners deck')).toBeInTheDocument();
    expect(contacts[0]?.calls).toContainEqual(['eq', 'company_id', 7]);
    expect(tasks[0]?.calls).toContainEqual(['eq', 'company_id', 7]);
    const rail = within(screen.getByRole('complementary', { name: 'Lead details and people' }));
    expect(rail.getByText('1 / 3')).toBeInTheDocument();
    expect(rail.getByText('Market entry and distribution')).toBeInTheDocument();
    expect(rail.getByText(/^Research · /)).toBeInTheDocument();
    expect(await rail.findByText('VP Sales')).toBeInTheDocument();
  });

  it('gives no way to write to a person who asked not to be contacted, and says so', async () => {
    answers({ contacts: ok(CONTACTS.map((contact) => ({ ...contact, opted_out_at: '2026-12-01T09:00:00Z' }))) });
    renderPage();
    const rail = within(await screen.findByRole('complementary', { name: 'Lead details and people' }));
    expect((await rail.findAllByText('Opted out 01/12/2026')).length).toBeGreaterThan(0);
    expect(rail.queryByRole('link', { name: /^(Write an e-mail to|Call) / })).not.toBeInTheDocument();
  });

  it('marks a lead without activity for two weeks as stale', async () => {
    answers({ leads: ok({ ...LEAD, last_activity_at: '2026-11-24T09:00:00+00:00' }) });
    renderPage();
    await ready();
    expect(screen.getByText('Stale: no activity for 16 days')).toBeInTheDocument();
  });

  it('shows a lead in review with its evidence, score and people, and accepts it at once', async () => {
    const user = userEvent.setup();
    const { leads } = answers({ leads: ok({ ...LEAD, status: 'needs_review', stage: null, decided_at: null, stage_changed_at: null }) });
    fakeSupabase.rpc.mockResolvedValue({ data: { ...LEAD, status: 'open' }, error: null });
    renderPage();
    await ready();
    expect(screen.getByRole('heading', { name: 'Approve or reject' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Review' })).toHaveAttribute('href', '/review');
    expect(await screen.findByText('We are looking for a distribution partner in western India.')).toBeInTheDocument();
    expect(screen.getByText('They opened a Mumbai office in October.')).toBeInTheDocument();
    expect(screen.getByText('No source states: Annual revenue')).toBeInTheDocument();
    expect(screen.getByText('We are 120 people.', { exact: false })).toBeInTheDocument();
    expect((await screen.findAllByRole('img', { name: /^Score \d+ of 100$/ })).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Confirm Dan Bar as a contact' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Lead stage' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit: Expected value \(USD\)/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close lead' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reopen' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Accept/ }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('decide_lead', { p_lead_id: 12, p_decision: 'accept' }));
    expect(await screen.findByText('AquaPure Systems was accepted and is in the lead flow')).toBeInTheDocument();
    expect(updates(leads)).toEqual([]);
  });

  it('sends a lead in review to verify from "Other decision", asking for the note first', async () => {
    const user = userEvent.setup();
    answers({ leads: ok({ ...LEAD, status: 'needs_review', stage: null }) });
    fakeSupabase.rpc.mockResolvedValue({ data: LEAD, error: null });
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Other decision' }));
    await user.click(screen.getByRole('menuitem', { name: 'Verify' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Verify AquaPure Systems' }));
    await user.click(dialog.getByRole('button', { name: 'Send to verify' }));
    expect(dialog.getByText('This decision needs a note.')).toBeInTheDocument();
    expect(writes()).toEqual([]);
    await user.type(dialog.getByRole('textbox', { name: /^What should be checked/ }), ' Is the Mumbai office real? ');
    await user.click(dialog.getByRole('button', { name: 'Send to verify' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('decide_lead', { p_lead_id: 12, p_decision: 'verify', p_note: 'Is the Mumbai office real?' }));
    expect(await screen.findByText('AquaPure Systems: a verify task was made for the owner')).toBeInTheDocument();
  });

  it('asks for an owner before a lead without one can be decided, and assigns one', async () => {
    const user = userEvent.setup();
    answers({ leads: ok({ ...LEAD, status: 'manual_assignment', stage: null, owner_id: null, owner: null }), profiles: ok([SHIR, { id: 'u2', display_name: 'Dana' }]) });
    fakeSupabase.rpc.mockResolvedValue({ data: LEAD, error: null });
    renderPage();
    await ready();
    expect(screen.getByRole('heading', { name: 'Assign an owner' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Accept/ })).not.toBeInTheDocument();
    await user.keyboard('a');
    expect(writes()).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Assign' }));
    expect(screen.getByText('Choose a person first.')).toBeInTheDocument();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Owner' }), 'Dana');
    await user.click(screen.getByRole('button', { name: 'Assign' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('assign_lead', { p_lead_id: 12, p_owner_id: 'u2' }));
    expect(await screen.findByText('Dana owns this lead now')).toBeInTheDocument();
  });

  it('decides a deferred lead again: reject needs a reason, and a note for "Other"', async () => {
    const user = userEvent.setup();
    answers({ leads: ok({ ...LEAD, status: 'deferred', stage: null, defer_until: '2027-02-01', decision_note: 'Budget next year' }) });
    fakeSupabase.rpc.mockResolvedValue({ data: LEAD, error: null });
    renderPage();
    await ready();
    expect(screen.getByRole('heading', { name: 'Deferred until 01/02/2027' })).toBeInTheDocument();
    expect(screen.getByText('Budget next year')).toBeInTheDocument();
    await user.keyboard('r');
    const dialog = within(screen.getByRole('dialog', { name: 'Reject AquaPure Systems' }));
    await user.click(dialog.getByRole('button', { name: 'Reject' }));
    expect(dialog.getByText('Rejecting needs a reason.')).toBeInTheDocument();
    await user.selectOptions(dialog.getByRole('combobox', { name: /^Reason/ }), 'Other');
    await user.click(dialog.getByRole('button', { name: 'Reject' }));
    expect(dialog.getByText('This decision needs a note.')).toBeInTheDocument();
    await user.type(dialog.getByRole('textbox', { name: /^Note/ }), 'Sold to a competitor');
    await user.click(dialog.getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('decide_lead', { p_lead_id: 12, p_decision: 'reject', p_reason: 'other', p_note: 'Sold to a competitor' }));
    expect(await screen.findByText('AquaPure Systems was rejected and excluded from searches')).toBeInTheDocument();
  });

  it('defers with a come-back date after today, 90 days ahead by default, and shows a refusal', async () => {
    const user = userEvent.setup();
    answers({ leads: ok({ ...LEAD, status: 'needs_review', stage: null }) });
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Assign an owner before deciding.' } });
    renderPage();
    await ready();
    await user.keyboard('d');
    const dialog = within(screen.getByRole('dialog', { name: 'Defer AquaPure Systems' }));
    const date = dialog.getByLabelText(/^Come back on/);
    expect(date).toHaveValue('2027-03-10');
    await user.type(dialog.getByRole('textbox', { name: /^Why not now/ }), 'After the trade show');
    await user.clear(date);
    await user.type(date, '2026-12-10');
    await user.click(dialog.getByRole('button', { name: 'Defer' }));
    expect(dialog.getByText('The come-back date must be after today.')).toBeInTheDocument();
    await user.clear(date);
    await user.type(date, '2027-01-15');
    await user.click(dialog.getByRole('button', { name: 'Defer' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('decide_lead', {
      p_lead_id: 12, p_decision: 'defer', p_note: 'After the trade show', p_defer_until: '2027-01-15',
    }));
    expect(await screen.findByText('The decision was not saved: Assign an owner before deciding.')).toBeInTheDocument();
  });

  it('shows a rejected lead with its reason and no way to decide it again', async () => {
    const user = userEvent.setup();
    answers({ leads: ok({ ...LEAD, status: 'rejected', stage: null, decision_reason: 'wrong_market', decision_note: 'Only Europe' }) });
    renderPage();
    await ready();
    expect(screen.getByRole('heading', { name: 'Rejected: Wrong market' })).toBeInTheDocument();
    expect(screen.getByText('Only Europe')).toBeInTheDocument();
    expect(await screen.findByText('Decided by Shir on 26/11/2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Accept/ })).not.toBeInTheDocument();
    await user.keyboard('a');
    expect(writes()).toEqual([]);
    expect(await screen.findByText('We are looking for a distribution partner in western India.')).toBeInTheDocument();
  });

  it('adds why this lead, facts, score, markets and suggested people to an accepted lead', async () => {
    answers();
    renderPage();
    await ready();
    expect(await screen.findByRole('heading', { name: 'Why this lead' })).toBeInTheDocument();
    expect(screen.getByText('We are looking for a distribution partner in western India.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Facts and sources' })).toBeInTheDocument();
    const rail = within(screen.getByRole('complementary', { name: 'Lead details and people' }));
    expect(await rail.findByText('Tier A')).toBeInTheDocument();
    expect(rail.getByRole('button', { name: /^Edit market: India/ })).toBeInTheDocument();
    expect(rail.getByRole('button', { name: 'Confirm Dan Bar as a contact' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Approve or reject' })).not.toBeInTheDocument();
  });

  it('shows a lead in review in Hebrew', async () => {
    answers({ leads: ok({ ...LEAD, status: 'needs_review', stage: null }) });
    renderPage('/leads/12', 'he');
    await ready();
    expect(screen.getByRole('heading', { name: 'לאשר או לדחות' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^אישור/ })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'למה עכשיו' })).toBeInTheDocument();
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
    await user.click(await screen.findByRole('button', { name: /^Move to Quote/ }));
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
    expect(await screen.findByRole('heading', { name: 'Close the deal' })).toBeInTheDocument();
    expect(screen.getByText('This is the last stage: close it as won or without a deal.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Move to/ })).not.toBeInTheDocument();
  });

  it('closes as lost with a reason through the database, "do not suggest again" on by default', async () => {
    const user = userEvent.setup();
    const { leads } = answers();
    fakeSupabase.rpc.mockResolvedValue({ data: { ...LEAD, status: 'lost' }, error: null });
    renderPage();
    await ready();
    await choose(user, 'Close lead', 'Close as lost');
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
    expect(writes()).toEqual([]);
    await choose(user, 'Close lead', /^Mark as won/);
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
    expect(screen.queryByRole('button', { name: 'Close lead' })).not.toBeInTheDocument();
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
    await user.click(screen.getByRole('button', { name: /^Edit: Expected value \(USD\)/ }));
    const field = screen.getByRole('spinbutton', { name: 'Edit: Expected value (USD)' });
    await user.clear(field);
    await user.type(field, '60000{Enter}');
    await waitFor(() => expect(updates(leads)).toEqual([{ expected_value_usd: 60000 }]));
    await user.click(screen.getByRole('button', { name: /^Edit: Actual revenue \(USD\)/ }));
    await user.type(screen.getByRole('spinbutton', { name: 'Edit: Actual revenue (USD)' }), '1200{Enter}');
    await waitFor(() => expect(updates(leads)).toHaveLength(2));
    expect(updates(leads)[1]).toEqual({ actual_revenue_usd: 1200 });
    await user.click(screen.getByRole('button', { name: /^Edit: Model/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Edit: Model' }), 'Commission');
    await user.click(screen.getByRole('heading', { level: 1, name: 'A distributor in India' }));
    await waitFor(() => expect(updates(leads)).toHaveLength(3));
    expect(updates(leads)[2]).toEqual({ deal_model: 'commission' });
    await user.click(screen.getByRole('button', { name: /^Edit: Business need/ }));
    await user.clear(screen.getByRole('textbox', { name: 'Edit: Business need' }));
    await user.keyboard('{Enter}');
    expect(await screen.findByText('A lead needs a business need.')).toBeInTheDocument();
    expect(updates(leads)).toHaveLength(3);
  });

  it('changes the target country in place, and refuses an empty one', async () => {
    const user = userEvent.setup();
    const { leads } = answers();
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit: Target country India' }));
    const field = screen.getByRole('textbox', { name: 'Edit: Target country' });
    await user.clear(field);
    await user.type(field, 'Japan{Enter}');
    await waitFor(() => expect(updates(leads)).toEqual([{ target_country: 'Japan' }]));
    await user.click(await screen.findByRole('button', { name: /^Edit: Target country/ }));
    await user.clear(screen.getByRole('textbox', { name: 'Edit: Target country' }));
    await user.keyboard('{Enter}');
    expect(await screen.findByText('A lead needs a target country.')).toBeInTheDocument();
    expect(updates(leads)).toHaveLength(1);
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
    expect(screen.getByRole('button', { name: 'סגירת הליד' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'שלב הליד' })).getByText('פגישה')).toBeInTheDocument();
    expect(await screen.findByText('השלב שונה ל"פגישה"')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'פרטי הליד ואנשים' })).toBeInTheDocument();
  });

  it('sets the step by hand with the M key, and asks for an owner where one is needed', async () => {
    const user = userEvent.setup();
    answers({ leads: ok({ ...LEAD, owner_id: null, owner: null }) });
    fakeSupabase.rpc.mockResolvedValue({ data: { ...LEAD, stage: 'quote' }, error: null });
    renderPage();
    await ready();
    await user.keyboard('m');
    const dialog = within(screen.getByRole('dialog', { name: 'Set the step of AquaPure Systems' }));
    await user.click(dialog.getByRole('radio', { name: 'Quote' }));
    expect(dialog.getByText('Assign an owner before setting this step.')).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Set the step' }));
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('set_lead_step', expect.anything());
    await user.click(dialog.getByRole('radio', { name: 'Come back later' }));
    await user.type(dialog.getByLabelText(/Note/), 'Budget next year');
    await user.click(dialog.getByRole('button', { name: 'Set the step' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_lead_step', { p_lead_id: 12, p_step: 'deferred', p_note: 'Budget next year' }));
    expect(await screen.findByText('Step set: Come back later')).toBeInTheDocument();
  });

  it('records when the company replied, and shows the database’s refusal', async () => {
    const user = userEvent.setup();
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'A reply cannot be in the future.' } });
    renderPage();
    await ready();
    // Nothing says so before there is a reply.
    expect(screen.queryByText('Replied')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Record a reply…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'When did AquaPure Systems reply?' }));
    await user.click(dialog.getByRole('button', { name: 'Record the reply' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('record_lead_reply', { p_lead_id: 12, p_replied_at: expect.any(String) }));
    expect(await dialog.findByText('A reply cannot be in the future.')).toBeInTheDocument();
  });

  it('asks for a meeting at the meeting stage, schedules one from the lead and then shows it as the next step', async () => {
    const user = userEvent.setup();
    const { meetings } = answers({ meetings: ok([]), leads: ok(withCompany({ meetings: [] })) });
    fakeSupabase.rpc.mockResolvedValue({ data: meetingRow(), error: null });
    renderPage();
    await ready();
    expect(await screen.findByRole('heading', { name: 'Schedule a meeting' })).toBeInTheDocument();
    expect(meetings[0]?.calls).toContainEqual(['eq', 'lead_id', 12]);
    expect(screen.queryByRole('heading', { name: 'Meetings' })).not.toBeInTheDocument();

    const [nextStep] = screen.getAllByRole('button', { name: 'Schedule' });
    if (nextStep) await user.click(nextStep);
    const dialog = within(await screen.findByRole('dialog', { name: 'Schedule a meeting' }));
    await user.type(dialog.getByLabelText(/^Purpose/), 'First call');
    fireEvent.change(dialog.getByLabelText(/^Date/), { target: { value: '2026-12-15' } });
    fireEvent.change(dialog.getByLabelText(/^Time/), { target: { value: '10:30' } });
    await user.click(dialog.getByRole('checkbox', { name: /Noa Levi/ }));
    await user.click(dialog.getByRole('button', { name: 'Schedule' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('schedule_meeting', expect.objectContaining({
      p_lead_id: 12, p_title: 'First call', p_contact_ids: [5], p_person_ids: ['u1'], p_duration_minutes: 60,
    })));
    expect(writes()[0]?.[1]).not.toHaveProperty('p_company_id');
  });

  it('shows the coming meeting as the next step, and asks for the summary once its time has passed', async () => {
    const user = userEvent.setup();
    const booked = (scheduled_at: string) => withCompany({ meetings: [{ id: 40, status: 'scheduled', scheduled_at, created_at: '2026-12-01T09:00:00+00:00', lead_id: 12 }] });
    answers({ meetings: ok([meetingRow()]), leads: ok(booked('2026-12-11T10:00:00+00:00')) });
    const first = renderPage();
    await ready();
    expect(await screen.findByRole('heading', { name: /^Meeting on / })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Meetings' })).getByText('Scheduled')).toBeInTheDocument();
    first.unmount();

    answers({ leads: ok(booked('2026-12-09T10:00:00+00:00')) });
    answerMeetings([meetingRow({ scheduled_at: '2026-12-09T10:00:00+00:00' })]);
    renderPage();
    await ready();
    expect(await screen.findByRole('heading', { name: 'Summarize the meeting' })).toBeInTheDocument();
    expect(screen.getByText('Needs a summary')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Summarize' }));
    const panel = within(await screen.findByRole('complementary', { name: 'AquaPure Systems' }));
    expect(await panel.findByRole('heading', { name: 'First call about distribution' })).toBeInTheDocument();
    await user.type(panel.getByLabelText(/^What happened/), 'They want a pilot.');
    await user.click(panel.getByRole('button', { name: /^Save summary/ }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('complete_meeting', expect.objectContaining({ p_meeting_id: 40, p_summary: 'They want a pilot.' })));
  });

  describe('the next step of a lead at the first stage', () => {
    const draft = (changes: Record<string, unknown>) => ({ id: 9, kind: 'first_approach', status: 'pending', channel: 'email', contact_id: 5, created_at: '2026-12-01T09:00:00+00:00', sent_at: null, ...changes });
    const nobody = { contacts: [], meetings: [] };
    it.each([
      ['somebody can be reached', { meetings: [] }, { drafts: [] }, 'Write the first message', 'Write first approach', null],
      ['nobody can be reached', nobody, { drafts: [] }, 'Find a way to reach them', 'Open the company', '/companies/7'],
      ['only a suggested person', { ...nobody, contacts: LEAD.company.contacts.slice(1) }, { drafts: [] }, 'Choose who to contact', 'Open its people', '/companies/7'],
      ['a draft waits for approval', { meetings: [] }, { drafts: [draft({})] }, 'Approve & send the message', 'Open draft', '/outreach?view=approve&draft=9'],
      ['a draft is approved', { meetings: [] }, { drafts: [draft({ status: 'approved' })] }, 'Approve & send the message', 'Open draft', '/outreach?view=send&draft=9'],
      ['a message just went out', { meetings: [] }, { drafts: [draft({ status: 'sent', sent_at: '2026-12-09T09:00:00+00:00' })] }, 'Waiting for a reply', 'Record a reply…', null],
      ['a follow-up is due', { meetings: [] }, { drafts: [draft({ status: 'sent', sent_at: '2026-12-01T09:00:00+00:00' })] }, 'Send a second message', 'Write follow-up', '/outreach?view=followups&person=5'],
      ['they answered', { meetings: [] }, { drafts: [], replied_at: '2026-12-08T09:00:00+00:00' }, 'Schedule a meeting', 'Schedule', null],
    ])('%s', async (_case, company, changes, title, button, to) => {
      answers({ leads: ok(withCompany(company, { stage: 'approach', ...changes })) });
      renderPage();
      const block = within(await screen.findByRole('region', { name: title }));
      if (to === null) expect(block.getByRole('button', { name: button })).toBeInTheDocument();
      else expect(block.getByRole('link', { name: button })).toHaveAttribute('href', to);
    });
  });

  it('records from the next step that a connection request was accepted, before and after it is time to check (R-FLOW-28)', async () => {
    const user = userEvent.setup();
    const invited = (occurred_at: string) => ok(withCompany({ meetings: [], outbound: [{ occurred_at, channel: 'linkedin' }] } as never, { stage: 'approach', approach_step: 'invite_sent', drafts: [] }));
    answers({ leads: invited('2026-12-09T09:00:00+00:00') });
    fakeSupabase.rpc.mockResolvedValue({ data: LEAD, error: null });
    const { unmount } = renderPage();
    const waiting = within(await screen.findByRole('region', { name: 'Waiting for a reply' }));
    expect(waiting.getByText(/^If they do not accept, check again on/)).toBeInTheDocument();
    expect(waiting.getByRole('button', { name: 'They accepted' })).toBeInTheDocument();
    unmount();

    answers({ leads: invited('2026-11-20T09:00:00+00:00') });
    renderPage();
    const check = within(await screen.findByRole('region', { name: 'Check whether they accepted the connection' }));
    await user.click(check.getByRole('button', { name: 'They accepted' }));
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_tracker_status', { p_company_id: 7, p_status: 'invite_accepted' });
    expect(await screen.findByText('Recorded: the connection was accepted')).toBeInTheDocument();
  });

  it('says why the next step could not be worked out, without losing the page', async () => {
    answers({ settings: failed('permission denied for table settings') });
    renderPage();
    await ready();
    expect(await screen.findByText('The next step could not be worked out: permission denied for table settings')).toBeInTheDocument();
  });

  it('hands the lead over to another person from its details', async () => {
    const user = userEvent.setup();
    answers({ profiles: ok([{ id: 'u2', display_name: 'Dana' }, SHIR]) });
    fakeSupabase.rpc.mockResolvedValue({ data: { ...LEAD, owner_id: 'u2' }, error: null });
    renderPage();
    await ready();
    await user.click(screen.getByRole('button', { name: /^Edit: Owner/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Edit: Owner' }), 'Dana');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('assign_lead', { p_lead_id: 12, p_owner_id: 'u2' }));
    expect(await screen.findByText('Dana is the owner now')).toBeInTheDocument();
  });

  it('folds the facts away until they are asked for', async () => {
    const user = userEvent.setup();
    answers();
    renderPage();
    await ready();
    await screen.findByRole('heading', { name: 'Facts and sources' });
    expect(screen.queryByText('We are 120 people.', { exact: false })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Show/ }));
    expect(screen.getByText('We are 120 people.', { exact: false })).toBeInTheDocument();
  });

  it('adds a task of the lead', async () => {
    const user = userEvent.setup();
    const { tasks } = answers();
    renderPage();
    await ready();
    await choose(user, 'Add', 'Task');
    const dialog = within(screen.getByRole('dialog', { name: 'New task' }));
    expect(dialog.getByText('AquaPure Systems')).toBeInTheDocument();
    await user.type(dialog.getByRole('textbox', { name: /What needs doing/ }), 'Send references');
    await user.click(dialog.getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(tasks.find((query) => query.argsOf('insert'))?.argsOf('insert')?.[0]).toMatchObject({ company_id: 7, lead_id: 12, description: 'Send references' }));
  });
});
