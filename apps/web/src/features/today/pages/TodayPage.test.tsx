import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok } from '@/test/fakeQuery.ts';
import { FLOW_NOW, FLOW_ROWS, FLOW_SETTINGS, flowRow } from '@/test/flowRows.ts';
import { meetingRow } from '@/test/meetings.ts';
import { SETTINGS, answerRpc, queueRow, rpcOk } from '@/test/outreachDrafts.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { TodayPage } from './TodayPage.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

const task = (id: number, description: string, dueDate: string | null) => ({
  id, description, due_date: dueDate, done: false, assignee_id: 'u1', is_client_commitment: false, company_id: 101, company: { id: 101, name: 'Arava' },
});
const TASKS = [task(50, 'Send the deck', '2026-12-09'), task(51, 'Check the price list', '2026-12-12'), task(52, 'No date yet', null)];
const MY_ROWS = FLOW_ROWS.filter((row) => row.owner_id === 'u1');

/** Two drafts that wait for me, one I wrote for a colleague's lead, and one that is approved already. */
const DRAFTS = [
  queueRow({ draft_id: 1, lead_id: null, lead_owner_id: null }), queueRow({ draft_id: 2, lead_id: 99 }),
  queueRow({ draft_id: 3, lead_id: 98, lead_owner_id: 'u2' }), queueRow({ draft_id: 4, lead_id: 97, status: 'approved' }),
];

const answers = (changes: Partial<Record<'leads' | 'settings' | 'tasks' | 'meetings', ReturnType<typeof ok>>> = {}) => answerTables({
  leads: ok(MY_ROWS), settings: ok(FLOW_SETTINGS), tasks: ok(TASKS), meetings: ok([]), ...changes,
});

const section = (name: string) => within(screen.getByRole('region', { name }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(FLOW_NOW);
  answerRpc({ outreach_queue: rpcOk(DRAFTS), outreach_settings: rpcOk(SETTINGS) });
});
afterEach(() => vi.useRealTimers());

describe('TodayPage', () => {
  it('shows skeletons while the lists load', () => {
    answers();
    renderWithProviders(<TodayPage />);
    expect(screen.getByRole('heading', { name: /^Good (morning|afternoon|evening), Shir$/ })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument();
  });

  it('opens on my own day, and shows everyone\'s with the person of each row on request', async () => {
    const hers = { ...task(53, 'Ring the port', '2026-12-09'), assignee_id: 'u2', assignee: { id: 'u2', display_name: 'Dana' } };
    const owed = { ...task(54, 'Send us the forecast', '2026-12-09'), is_client_commitment: true };
    answers({ tasks: ok([...TASKS, hers, owed]) });
    renderWithProviders(<TodayPage />);
    await screen.findByRole('region', { name: 'Today' });
    expect(screen.getByRole('radio', { name: 'Only mine' })).toBeChecked();
    expect(screen.queryByText('Ring the port')).not.toBeInTheDocument();
    expect(section('Today').getByText('Send the deck')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Everyone' }));
    expect(section('Today').getByText('Ring the port')).toBeInTheDocument();
    expect(section('Today').getByText('Dana')).toBeInTheDocument();
    expect(screen.queryByText('Send us the forecast')).not.toBeInTheDocument();
  });

  it('leads from my count of leads without a first message to mine alone', async () => {
    answers({ leads: ok([flowRow(21, 'One'), flowRow(22, 'Two')]), tasks: ok([]) });
    renderWithProviders(<TodayPage />);
    const link = () => section('Today').getByRole('link', { name: /Leads without a first message/ });
    await screen.findByRole('region', { name: 'Today' });
    expect(link()).toHaveAttribute('href', '/flow?step=approved&needs=all&owner=u1');
    await userEvent.click(screen.getByRole('radio', { name: 'Everyone' }));
    expect(link()).toHaveAttribute('href', '/flow?step=approved&needs=all');
  });

  it('puts what the app dated by itself under Time to check, one line that opens to its leads', async () => {
    const quiet = (id: number, name: string) => flowRow(id, name, { approach_step: 'invite_sent' }, { kind: 'fund', outbound: [{ occurred_at: '2026-12-01T09:00:00+00:00', channel: 'linkedin' }] });
    answers({ leads: ok([quiet(21, 'Hula Capital'), quiet(22, 'Jordan Fund')]), tasks: ok([]) });
    renderWithProviders(<TodayPage />);
    await screen.findByRole('region', { name: 'Time to check' });
    expect(screen.queryByRole('region', { name: 'Overdue' })).not.toBeInTheDocument();
    const line = section('Time to check').getByRole('button', { name: /Check whether they accepted.*2 funds/ });
    expect(screen.queryByText('Hula Capital')).not.toBeInTheDocument();
    await userEvent.click(line);
    expect(line).toHaveAttribute('aria-expanded', 'true');
    expect(section('Time to check').getByRole('link', { name: /Hula Capital/ })).toHaveAttribute('href', '/leads/21');
    expect(section('Time to check').getByRole('link', { name: /Jordan Fund/ })).toBeInTheDocument();
  });

  it('sorts what waits for me into Overdue, Today and Next 7 days, each row with its one button', async () => {
    answers();
    renderWithProviders(<TodayPage />);

    // Arava's next step is dated by its task (7 Dec), so it is late.
    await screen.findByRole('region', { name: 'Overdue' });
    const overdue = section('Overdue');
    expect(overdue.getByRole('link', { name: /Arava.*Write the first message.*Dana Levi/ })).toHaveAttribute('href', '/leads/1');
    expect(overdue.getByRole('link', { name: 'Write message' })).toHaveAttribute('href', '/leads/1');

    const today = section('Today');
    expect(today.getByRole('link', { name: /Leads to review.*1/ })).toHaveAttribute('href', '/review');
    expect(today.getByRole('checkbox', { name: 'Mark done: Send the deck' })).not.toBeChecked();
    expect(today.getByRole('link', { name: 'Arava' })).toHaveAttribute('href', '/companies/101');

    expect(section('Next 7 days').getByText('Check the price list')).toBeInTheDocument();
    // A card that waits on someone else, a closed card and a task without a date are not listed.
    expect(screen.queryByText(/Galil|Carmel|No date yet/)).not.toBeInTheDocument();
    expect(screen.getByText(/6 waiting for you, 1 overdue$/)).toBeInTheDocument();
  });

  it('lists my meetings that no card shows, with the summary to write as overdue', async () => {
    const { meetings } = answers({ meetings: ok([
      meetingRow({ id: 70, scheduled_at: '2026-12-08T09:00:00+00:00', lead_id: null, lead: null, company: { id: 9, name: 'Negev Water' } }),
      meetingRow({ id: 71, scheduled_at: '2026-12-11T09:00:00+00:00', lead_id: null, lead: null, company: { id: 9, name: 'Negev Water' }, title: 'Second call' }),
    ]) });
    renderWithProviders(<TodayPage />);
    await screen.findByRole('region', { name: 'Overdue' });
    expect(meetings[0]?.calls).toContainEqual(['eq', 'status', 'scheduled']);
    const overdue = section('Overdue');
    expect(overdue.getByRole('link', { name: 'Summarize' })).toHaveAttribute('href', '/meetings?meeting=70');
    expect(section('Next 7 days').getByRole('link', { name: /Negev Water.*Second call/ })).toHaveAttribute('href', '/meetings?meeting=71');
  });

  it('says each thing once: the drafts no card asks for are one row, and there are no tiles', async () => {
    // Everyone's: a colleague's too, and not what is approved.
    answers();
    renderWithProviders(<TodayPage />);
    await screen.findByRole('region', { name: 'Today' });
    await userEvent.click(screen.getByRole('radio', { name: 'Everyone' }));
    const today = section('Today');
    expect(await today.findByRole('link', { name: /Drafts to approve.*3/ })).toHaveAttribute('href', '/outreach?view=approve');
    expect(screen.getAllByText('Leads to review')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'At a glance' })).not.toBeInTheDocument();
  });

  it('shows the steps of my lead flow that have leads, each row leading to the flow filtered by it', async () => {
    answers();
    renderWithProviders(<TodayPage />);
    const flow = within(await screen.findByRole('region', { name: 'My lead flow' }));
    expect(flow.getByRole('link', { name: /^To review\s*1/ })).toHaveAttribute('href', '/flow?step=review&needs=all');
    expect(flow.getByRole('link', { name: /^Waiting for reply\s*1$/ })).toBeInTheDocument();
    // A step without leads takes no room.
    expect(flow.queryByRole('link', { name: /^Quote/ })).not.toBeInTheDocument();
  });

  it('ticks a task at once, saves it, and offers Undo', async () => {
    const { tasks } = answers();
    renderWithProviders(<TodayPage />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Mark done: Send the deck' }));
    expect(screen.queryByText('Send the deck')).not.toBeInTheDocument();
    const update = () => tasks.filter((query) => query.argsOf('update')).map((query) => [query.argsOf('update')?.[0], query.argsOf('eq')]);
    await waitFor(() => expect(update()).toEqual([[{ done: true }, ['id', 50]]]));

    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(update()).toEqual([[{ done: true }, ['id', 50]], [{ done: false }, ['id', 50]]]));
    expect(await screen.findByText('Send the deck')).toBeInTheDocument();
  });

  it('puts a task back when the database refuses it', async () => {
    const real = answers();
    renderWithProviders(<TodayPage />);
    const box = await screen.findByRole('checkbox', { name: 'Mark done: Send the deck' });
    answers({ tasks: failed('permission denied for table tasks') });
    await userEvent.click(box);
    expect(await screen.findByText('The change was not saved. Try again.')).toBeInTheDocument();
    expect(screen.getByText('permission denied for table tasks')).toBeInTheDocument();
    expect(screen.getByText('Send the deck')).toBeInTheDocument();
    expect(real.tasks).toHaveLength(1);
  });

  it('creates a task of mine for a company of my flow', async () => {
    const { tasks } = answers();
    renderWithProviders(<TodayPage />);
    await screen.findByRole('region', { name: 'Today' });
    await userEvent.click(screen.getByRole('button', { name: /^Task/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'New task' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Create task' }));
    expect(dialog.getByText('Choose the company it is about.')).toBeInTheDocument();
    // The companies of my flow are offered before anything is typed.
    await userEvent.click(dialog.getByRole('button', { name: 'Galil' }));
    await userEvent.type(dialog.getByRole('textbox', { name: /What needs doing/ }), ' Send references ');
    await userEvent.click(dialog.getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(tasks.find((query) => query.argsOf('insert'))?.argsOf('insert')?.[0]).toEqual({
      company_id: 103, lead_id: null, description: 'Send references', assignee_id: 'u1', due_date: null, is_client_commitment: false,
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('names the tasks without a date, which no section lists', async () => {
    answers();
    renderWithProviders(<TodayPage />);
    expect(await screen.findByRole('link', { name: '1 without a date' })).toHaveAttribute('href', '/tasks');
  });

  it('says so when nothing is due, with the next dated thing', async () => {
    answers({ leads: ok([]), tasks: ok([task(60, 'Renew the contract', '2027-01-20')])});
    answerRpc({ outreach_queue: rpcOk([]), outreach_settings: rpcOk(SETTINGS) });
    renderWithProviders(<TodayPage />);
    expect(await screen.findByText('You are clear for today')).toBeInTheDocument();
    expect(screen.getByText('Next: Renew the contract · 20 Jan 2027')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Review' })).toHaveAttribute('href', '/review');
    expect(screen.getByRole('link', { name: 'Open Lead flow' })).toHaveAttribute('href', '/flow');
    expect(screen.getByText(/nothing is waiting for you$/)).toBeInTheDocument();
  });

  it('shows the error with a retry in place of the lists', async () => {
    answers({ leads: failed('permission denied for table leads') });
    renderWithProviders(<TodayPage />);
    expect(await screen.findByText('permission denied for table leads')).toBeInTheDocument();
    answers();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('region', { name: 'Overdue' })).toBeInTheDocument();
  });

  it('renders in Hebrew', async () => {
    answers();
    renderWithProviders(<TodayPage />, { language: 'he' });
    expect(await screen.findByRole('region', { name: 'באיחור' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^(בוקר טוב|צהריים טובים|ערב טוב), Shir$/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'כתיבת הודעה' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'תהליך הלידים שלי' })).toBeInTheDocument();
    expect(screen.getByText('7.12')).toBeInTheDocument();
  });
});
