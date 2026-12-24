import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { FLOW_NOW, FLOW_ROWS, FLOW_SETTINGS, flowRow } from '@/test/flowRows.ts';
import { setMediaQuery } from '@/test/matchMedia.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { FlowPage } from './FlowPage.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

const ACTIVITIES = [
  { id: 1, channel: 'email', summary: 'First approach sent', occurred_at: '2026-12-03T09:00:00+00:00', via_agent: false, user: { id: 'u1', display_name: 'Shir' }, contact: null },
];

const answers = (changes: Partial<Record<'leads' | 'settings' | 'tasks' | 'activities', ReturnType<typeof ok>>> = {}) => answerTables({
  leads: ok(FLOW_ROWS), settings: ok(FLOW_SETTINGS), tasks: ok({ id: 71 }), activities: ok(ACTIVITIES), ...changes,
});

const companies = () => screen.getAllByRole('row').filter((row) => row.hasAttribute('data-row')).map((row) => within(row).getAllByRole('cell')[0]?.textContent);
const groups = () => screen.getAllByRole('button', { expanded: true }).map((button) => button.textContent);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(FLOW_NOW);
});
afterEach(() => vi.useRealTimers());

describe('FlowPage', () => {
  it('shows skeleton rows while the board loads, and reads everyone\'s cards', async () => {
    const { leads: cards } = answers();
    renderWithProviders(<FlowPage />, { route: '/flow?view=table' });
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    await screen.findByText('Arava');
    expect(cards[0]?.calls.some((call) => call[1] === 'owner_id')).toBe(false);
  });

  it('opens on the cards that need me, grouped by step in the flow\'s order', async () => {
    answers();
    renderWithProviders(<FlowPage />, { route: '/flow?view=table' });
    await screen.findByText('Arava');
    expect(groups()).toEqual(['To review1', 'Approved1']);
    expect(companies()).toEqual(['NNegevIndia', 'AAravaIndia']);
    expect(screen.getByRole('button', { name: /^Needs me: ?2$/ })).toBeInTheDocument();
    // The date of Arava's next step passed two days ago.
    expect(within(screen.getByRole('row', { name: /Arava/ })).getAllByText('Overdue:')[0]).toBeInTheDocument();
  });

  it('shows every card once "Needs me" is off, the closed ones last and split by outcome', async () => {
    answers();
    renderWithProviders(<FlowPage />, { route: '/flow?view=table' });
    await userEvent.click(await screen.findByRole('button', { name: /^Needs me: ?2$/ }));
    expect(groups()).toEqual(['To review1', 'Approved1', 'First message1', 'Waiting for reply1', 'Became clients1']);
    const galil = within(screen.getByRole('row', { name: /Galil/ }));
    expect(galil.getByText('Waiting for a reply')).toBeInTheDocument();
    expect(galil.getByText('Itai Golan')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Carmel/ })).getByText('Won – became a client')).toBeInTheDocument();
  });

  it('filters by search, market, owner and the step in the address', async () => {
    answers();
    renderWithProviders(<FlowPage />, { route: '/flow?needs=all&step=message' });
    await screen.findByText('Sharon');
    expect(companies()).toEqual(['SSharonJapan']);
    await userEvent.click(screen.getByRole('button', { name: 'Clear the filter: Step' }));
    expect(companies()).toHaveLength(5);

    await userEvent.click(screen.getByRole('button', { name: /Market/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Japan' }));
    expect(companies()).toEqual(['SSharonJapan']);
    await userEvent.click(screen.getByRole('button', { name: 'Clear the filter: Market' }));

    await userEvent.click(screen.getByRole('button', { name: /Owner/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Shir' }));
    expect(companies()).toHaveLength(4);
    await userEvent.click(screen.getByRole('button', { name: 'Clear the filter: Owner' }));

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search company or contact' }), 'itai');
    expect(companies()).toEqual(['GGalilIndia']);
  });

  it('opens on the overview: a count for each status, and the leads of the largest one', async () => {
    answers();
    renderWithProviders(<FlowPage />, { route: '/flow' });
    const counts = within(await screen.findByRole('region', { name: 'Where the leads stand' }));
    expect(counts.getByRole('button', { name: /^Not started/ })).toHaveAttribute('aria-pressed', 'true');
    expect(counts.getByRole('button', { name: /^Not started/ })).toHaveTextContent('Not started3Dana 1Shir 2');
    expect(companies()).toEqual(['Arava', 'Galil', 'Sharon']);
    // The filters that the counts are there to set are not offered above them.
    expect(screen.queryByRole('button', { name: /^Needs me/ })).not.toBeInTheDocument();
  });

  it('a count shows its leads under it, a second click on what is missing goes back, and the table keeps the choice', async () => {
    answers();
    renderWithProviders(<FlowPage />, { route: '/flow' });
    const overdue = await screen.findByRole('button', { name: /date of the next step has passed/ });
    await userEvent.click(overdue);
    expect(overdue).toHaveAttribute('aria-pressed', 'true');
    expect(companies()).toEqual(['Arava']);
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
    await userEvent.click(overdue);
    expect(companies()).toEqual(['Arava', 'Galil', 'Sharon']);
    await userEvent.click(screen.getByRole('button', { name: /meeting/i }));
    expect(screen.getByText('No leads here')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Not started/ }));
    await userEvent.click(screen.getByRole('radio', { name: 'Table' }));
    expect(screen.getByRole('button', { name: 'Clear the filter: Status' })).toBeInTheDocument();
    expect(companies()).toEqual(['AAravaIndia', 'SSharonJapan', 'GGalilIndia']);
  });

  it('narrows the overview to one person, and a row opens the quick view', async () => {
    answers();
    renderWithProviders(<FlowPage />, { route: '/flow' });
    await userEvent.click(await screen.findByRole('radio', { name: 'Dana' }));
    expect(companies()).toEqual(['Sharon']);
    await userEvent.click(screen.getByRole('radio', { name: 'Everyone' }));
    await userEvent.click(screen.getByRole('row', { name: /Arava/ }));
    expect(screen.getByRole('complementary', { name: 'Arava' })).toBeInTheDocument();
    await userEvent.keyboard('j');
    expect(screen.getByRole('complementary', { name: 'Galil' })).toBeInTheDocument();
  });

  it('shows the first eight of a long list until it is asked for all, and says what was not logged', async () => {
    answers({ leads: ok(Array.from({ length: 10 }, (_, index) => flowRow(index + 1, `Company ${index + 10}`, { approach_step: 'linkedin_sent' }))) });
    renderWithProviders(<FlowPage />, { route: '/flow' });
    const all = await screen.findByRole('button', { name: 'Show all 10' });
    expect(companies()).toHaveLength(8);
    expect(screen.getAllByText('Nothing logged')).toHaveLength(8);
    await userEvent.click(all);
    expect(companies()).toHaveLength(10);
    expect(all).not.toBeInTheDocument();
  });

  it('says when the filters hide everything, and clears them', async () => {
    answers();
    renderWithProviders(<FlowPage />, { route: '/flow?q=zzz' });
    expect(await screen.findByText('Nothing matches these filters')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(companies()).toHaveLength(5);
  });

  it('opens the quick view on a row click: next step with its button, properties, recent activity', async () => {
    const { activities } = answers();
    renderWithProviders(<FlowPage />, { route: '/flow?view=table' });
    await userEvent.click(await screen.findByRole('row', { name: /Arava/ }));
    const panel = within(screen.getByRole('complementary', { name: 'Arava' }));
    expect(panel.getByRole('heading', { name: 'Write the first message' })).toBeInTheDocument();
    expect(panel.getByText('Approved')).toBeInTheDocument();
    expect(panel.getAllByRole('button', { name: 'Write first approach' })).toHaveLength(1);
    expect(panel.getByRole('link', { name: /Open the lead/ })).toHaveAttribute('href', '/leads/1');
    expect(panel.getByText('Call Dana')).toBeInTheDocument();
    expect(await panel.findByText('First approach sent')).toBeInTheDocument();
    expect(activities[0]?.calls).toContainEqual(['eq', 'company_id', 101]);
    expect(screen.getByRole('row', { name: /Arava/ })).toHaveAttribute('aria-selected', 'true');

    // K moves the quick view to the row above; Escape closes it.
    await userEvent.keyboard('k');
    expect(screen.getByRole('complementary', { name: 'Negev' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('edits the date of the next step in the quick view', async () => {
    const { tasks } = answers();
    renderWithProviders(<FlowPage />, { route: '/flow?peek=1' });
    await userEvent.click(await screen.findByRole('button', { name: /^Due date of the next step/ }));
    const field = screen.getByLabelText('Due date of the next step');
    expect(field).toHaveValue('2026-12-07');
    await userEvent.clear(field);
    await userEvent.type(field, '2026-12-15{Enter}');
    await waitFor(() => expect(tasks[0]?.calls.slice(0, 2)).toEqual([['update', { due_date: '2026-12-15' }], ['eq', 'id', 71]]));
  });

  it('closes a card as lost only with a reason, and asks the database to exclude the company by default', async () => {
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: { id: 12, status: 'lost' }, error: null });
    renderWithProviders(<FlowPage />, { route: '/flow?peek=1' });
    await userEvent.click(await screen.findByRole('button', { name: 'Close…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Close Arava' }));
    expect(dialog.getByRole('radio', { name: 'Closed without a deal' })).toBeChecked();
    expect(dialog.getByRole('checkbox', { name: /Do not suggest this company again/ })).toBeChecked();

    await userEvent.click(dialog.getByRole('button', { name: 'Close the lead' }));
    expect(dialog.getByText('Closing without a deal needs a reason.')).toBeInTheDocument();
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();

    await userEvent.selectOptions(dialog.getByRole('combobox', { name: /Reason/ }), 'Not interested');
    await userEvent.type(dialog.getByRole('textbox', { name: /Note/ }), 'No budget this year');
    await userEvent.click(dialog.getByRole('button', { name: 'Close the lead' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('close_lead', {
      p_lead_id: 1, p_outcome: 'lost', p_reason: 'not_interested', p_dont_suggest: true, p_note: 'No budget this year',
    }));
    expect(await screen.findByText('Arava was closed')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes a card as won without a reason, and reopens a closed one', async () => {
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: { id: 12, status: 'won' }, error: null });
    renderWithProviders(<FlowPage />, { route: '/flow?peek=1&needs=all' });
    await userEvent.click(await screen.findByRole('button', { name: 'Close…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Close Arava' }));
    await userEvent.click(dialog.getByRole('radio', { name: 'Won – became a client' }));
    expect(dialog.queryByRole('combobox')).not.toBeInTheDocument();
    expect(dialog.queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Close the lead' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('close_lead', { p_lead_id: 1, p_outcome: 'won' }));

    await userEvent.click(screen.getByRole('row', { name: /Carmel/ }));
    const panel = within(screen.getByRole('complementary', { name: 'Carmel' }));
    expect(panel.queryByRole('button', { name: 'Close…' })).not.toBeInTheDocument();
    await userEvent.click(panel.getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('reopen_lead', { p_lead_id: 4 }));
    expect(await screen.findByText('Carmel is open again')).toBeInTheDocument();
  });

  it('shows the database\'s refusal inside the close dialog', async () => {
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'This company is already closed.' } });
    renderWithProviders(<FlowPage />, { route: '/flow?peek=1' });
    await userEvent.click(await screen.findByRole('button', { name: 'Close…' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Close Arava' }));
    await userEvent.click(dialog.getByRole('radio', { name: 'Won – became a client' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Close the lead' }));
    expect(await dialog.findByText('This company is already closed.')).toBeInTheDocument();
  });

  it('shows the board: one column per step, cards that link to the lead', async () => {
    answers();
    renderWithProviders(<FlowPage />, { route: '/flow?view=board&needs=all' });
    const board = within(await screen.findByRole('region', { name: 'Lead flow board' }));
    expect(board.getAllByRole('region').map((column) => column.getAttribute('aria-label'))).toEqual([
      'To review', 'Approved', 'First message', 'Waiting for reply', 'Replied', 'Meeting', 'Quote', 'Closed',
    ]);
    const approved = within(board.getByRole('region', { name: 'Approved' }));
    expect(approved.getByRole('link', { name: /Arava.*India · 37 days here.*Write the first message/ })).toHaveAttribute('href', '/leads/1');
    expect(within(board.getByRole('region', { name: 'Replied' })).getByText('Nothing here')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Table' }));
    expect(screen.getByRole('table', { name: 'Leads by lead-flow step' })).toBeInTheDocument();
    await userEvent.keyboard('b');
    expect(screen.getByRole('region', { name: 'Lead flow board' })).toBeInTheDocument();
  });

  it('on a phone a row opens the lead card, not the quick view', async () => {
    setMediaQuery('(max-width: 767px)', true);
    answers();
    renderWithProviders(<FlowPage />, { route: '/flow?view=table' });
    await userEvent.click(await screen.findByRole('row', { name: /Arava/ }));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('says where companies come from when the flow is empty', async () => {
    answers({ leads: ok([]) });
    renderWithProviders(<FlowPage />, { route: '/flow?view=table' });
    expect(await screen.findByText('No companies in the flow yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Review' })).toHaveAttribute('href', '/review');
  });

  it('shows the error with a retry', async () => {
    answers({ leads: failed('permission denied for table leads') });
    renderWithProviders(<FlowPage />, { route: '/flow?view=table' });
    expect(await screen.findByText('permission denied for table leads')).toBeInTheDocument();
    answers();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Arava')).toBeInTheDocument();
  });

  it('renders in Hebrew', async () => {
    answers();
    renderWithProviders(<FlowPage />, { route: '/flow?peek=1', language: 'he' });
    expect(await screen.findByRole('button', { name: /^מחכה לי: ?2$/ })).toBeInTheDocument();
    expect(groups()).toEqual(['לסקירה1', 'אושרו1']);
    const panel = within(screen.getByRole('complementary', { name: 'Arava' }));
    expect(panel.getByRole('heading', { name: 'לכתוב הודעה ראשונה' })).toBeInTheDocument();
    expect(panel.getByText('אושרו')).toBeInTheDocument();
    expect(panel.getByRole('button', { name: 'סגירה…' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'לוח' })).toBeInTheDocument();
  });

  it('sets the step of a lead by hand and records a reply from the quick view', async () => {
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: { id: 1 }, error: null });
    renderWithProviders(<FlowPage />, { route: '/flow?view=table' });
    await userEvent.click(await screen.findByRole('row', { name: /Arava/ }));
    const panel = within(screen.getByRole('complementary', { name: 'Arava' }));
    await userEvent.click(panel.getByRole('button', { name: 'Set the step…' }));
    const step = within(screen.getByRole('dialog', { name: 'Set the step of Arava' }));
    await userEvent.click(step.getByRole('radio', { name: 'Meeting' }));
    await userEvent.click(step.getByRole('button', { name: 'Set the step' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('set_lead_step', { p_lead_id: 1, p_step: 'meeting' }));
    await userEvent.click(panel.getByRole('button', { name: 'Record a reply…' }));
    const reply = within(screen.getByRole('dialog', { name: 'When did Arava reply?' }));
    await userEvent.click(reply.getByRole('button', { name: 'Record the reply' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('record_lead_reply', { p_lead_id: 1, p_replied_at: expect.any(String) }));
  });
});
