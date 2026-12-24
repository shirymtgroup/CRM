import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok, type FakeAnswer } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { DANA, OFFERINGS, SHIR, reviewLead } from '@/test/reviewLeads.ts';
import { ReviewPage } from './ReviewPage.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

const FIRST = reviewLead({ id: 12 });
const SECOND = reviewLead({ id: 13, companyName: 'Galil Foods', subsector_fit: 'unknown', business_need: 'A partner in Japan', target_country: 'Japan',
  owner_id: DANA.id, owner: DANA, flags: ['weak_evidence'] });

type Table = 'leads' | 'offerings' | 'profiles' | 'contacts';
const answers = (changes: Partial<Record<Table, FakeAnswer>> = {}) => answerTables<Table>({
  leads: ok([SECOND, FIRST]), offerings: ok(OFFERINGS), profiles: ok([SHIR, DANA]), contacts: ok(null), ...changes,
});

function renderPage(route = '/review', language: 'en' | 'he' = 'en') {
  return renderWithProviders(
    <Routes>
      <Route path="/review" element={<ReviewPage />} />
      <Route path="/leads/:id" element={<p>Lead page</p>} />
    </Routes>,
    { route, language },
  );
}

const detail = (name = 'AquaPure Systems') => screen.findByRole('heading', { level: 2, name });
const options = () => within(screen.getByRole('listbox', { name: 'Leads to decide on' })).getAllByRole('option');
const selectedName = () => options().find((option) => option.getAttribute('aria-selected') === 'true')?.textContent ?? '';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T09:00:00+00:00'));
});
afterEach(() => vi.useRealTimers());

describe('ReviewPage', () => {
  it('shows skeletons while loading, then the queue by score beside the first lead', async () => {
    const { leads } = answers();
    renderPage();
    expect(screen.getAllByRole('status', { name: 'Loading…' }).length).toBeGreaterThan(0);
    await detail();
    expect(leads[0]?.calls).toContainEqual(['in', 'status', ['needs_review', 'manual_assignment']]);
    expect(options().map((option) => option.textContent)).toEqual([expect.stringContaining('AquaPure Systems'), expect.stringContaining('Galil Foods')]);
    // The list shows the company, the day the lead was added and a small dot for a flag.
    expect(within(options()[1] as HTMLElement).getByRole('img', { name: 'Weak evidence' })).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText('We are looking for a distribution partner.')).toBeInTheDocument();
    expect(screen.getByText('Opened a Mumbai office.')).toBeInTheDocument();
    expect(screen.getByText('No source states: Annual revenue')).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: /^Score \d+ of 100$/ }).length).toBeGreaterThan(0);
    expect(screen.getByText('IN-WATER v3')).toBeInTheDocument();
    expect(screen.getByText('50–200 employees')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm Noa Levi as a contact' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Open full card/ })).toHaveAttribute('href', '/leads/12');
    // The first opening is stored for the review time.
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('open_lead_for_review', { p_lead_id: 12 }));
  });

  it('says so when there is nothing to review, and shows what the database reports', async () => {
    answers({ leads: ok([]) });
    const view = renderPage();
    expect(await screen.findByText('Nothing to review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Search templates' })).toHaveAttribute('href', '/search');
    view.unmount();
    answers({ leads: failed('permission denied for table leads') });
    renderPage();
    expect(await screen.findByText('permission denied for table leads')).toBeInTheDocument();
  });

  it('accepts with A at once, moves to the next lead before the answer, and confirms with a toast', async () => {
    const user = userEvent.setup();
    answers();
    let answer: (value: unknown) => void = () => undefined;
    fakeSupabase.rpc.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    renderPage();
    await detail();
    await user.keyboard('a');
    expect(fakeSupabase.rpc).toHaveBeenCalledWith('decide_lead', { p_lead_id: 12, p_decision: 'accept' });
    expect(await detail('Galil Foods')).toBeInTheDocument();
    expect(options()).toHaveLength(1);
    answer({ data: { ...FIRST, status: 'open' }, error: null });
    expect(await screen.findByText('AquaPure Systems was accepted and is in the lead flow')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open the lead flow' })).toBeInTheDocument();
  });

  it('brings the lead back with the reason when the database refuses', async () => {
    const user = userEvent.setup();
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'This lead was already decided.' } });
    renderPage();
    await detail();
    await user.click(screen.getByRole('button', { name: /^Accept/ }));
    expect(await screen.findByText('The decision was not saved: This lead was already decided.')).toBeInTheDocument();
    expect(await detail()).toBeInTheDocument();
    expect(options()).toHaveLength(2);
  });

  it('asks Verify for a note before sending it', async () => {
    const user = userEvent.setup();
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: FIRST, error: null });
    renderPage();
    await detail();
    await user.keyboard('v');
    const dialog = within(screen.getByRole('dialog', { name: 'Verify AquaPure Systems' }));
    await user.click(dialog.getByRole('button', { name: 'Send to verify' }));
    expect(dialog.getByText('This decision needs a note.')).toBeInTheDocument();
    await user.type(dialog.getByRole('textbox', { name: /^What should be checked/ }), 'Is the office open?');
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('decide_lead', { p_lead_id: 12, p_decision: 'verify', p_note: 'Is the office open?' }));
    expect(await screen.findByText('AquaPure Systems: a verify task was made for the owner')).toBeInTheDocument();
  });

  it('defers to the default date 90 days ahead, with a note', async () => {
    const user = userEvent.setup();
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: FIRST, error: null });
    renderPage();
    await detail();
    await user.click(screen.getByRole('button', { name: /^Not now/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Defer AquaPure Systems' }));
    await user.click(dialog.getByRole('button', { name: 'Defer' }));
    expect(dialog.getByText('This decision needs a note.')).toBeInTheDocument();
    await user.type(dialog.getByRole('textbox', { name: /^Why not now/ }), 'Budget next year');
    await user.click(dialog.getByRole('button', { name: 'Defer' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('decide_lead', {
      p_lead_id: 12, p_decision: 'defer', p_note: 'Budget next year', p_defer_until: '2027-03-10',
    }));
    expect(await screen.findByText('AquaPure Systems comes back on 10/03/2027')).toBeInTheDocument();
  });

  it('asks Reject for a reason, and cancels with nothing sent', async () => {
    const user = userEvent.setup();
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: FIRST, error: null });
    renderPage();
    await detail();
    await user.keyboard('r');
    let dialog = within(screen.getByRole('dialog', { name: 'Reject AquaPure Systems' }));
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('decide_lead', expect.anything());
    await user.keyboard('r');
    dialog = within(screen.getByRole('dialog', { name: 'Reject AquaPure Systems' }));
    await user.click(dialog.getByRole('button', { name: 'Reject' }));
    expect(dialog.getByText('Rejecting needs a reason.')).toBeInTheDocument();
    await user.selectOptions(dialog.getByRole('combobox', { name: /^Reason/ }), 'Wrong market');
    await user.click(dialog.getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('decide_lead', { p_lead_id: 12, p_decision: 'reject', p_reason: 'wrong_market' }));
    expect(await screen.findByText('AquaPure Systems was rejected and excluded from searches')).toBeInTheDocument();
  });

  it('shows only "Assign an owner" for a lead without one, and assigns through the database', async () => {
    const user = userEvent.setup();
    answers({ leads: ok([reviewLead({ id: 12, status: 'manual_assignment', owner_id: null, owner: null })]) });
    fakeSupabase.rpc.mockResolvedValue({ data: FIRST, error: null });
    renderPage();
    await detail();
    expect(screen.getByRole('toolbar', { name: 'Assign an owner' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Accept/ })).not.toBeInTheDocument();
    await user.keyboard('a');
    expect(fakeSupabase.rpc).not.toHaveBeenCalledWith('decide_lead', expect.anything());
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Owner' }), 'Dana');
    await user.click(screen.getByRole('button', { name: 'Assign' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('assign_lead', { p_lead_id: 12, p_owner_id: 'u2' }));
    expect(await screen.findByText('Dana owns this lead now')).toBeInTheDocument();
  });

  it('shows rejected leads read-only, and switches views with the control and the number keys', async () => {
    const user = userEvent.setup();
    const { leads } = answers({ leads: ok([reviewLead({ id: 12, status: 'rejected', decision_reason: 'duplicate', decision_note: 'Same as Aqua Ltd',
      decided_at: '2026-12-02T09:00:00Z', decider: SHIR })]) });
    renderPage('/review?view=rejected');
    await detail();
    expect(screen.getByRole('radio', { name: 'Rejected' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Rejected: Duplicate')).toBeInTheDocument();
    expect(screen.getByText('Same as Aqua Ltd')).toBeInTheDocument();
    expect(screen.getByText('Decided by Shir on 02/12/2026')).toBeInTheDocument();
    expect(screen.queryByRole('toolbar', { name: 'Decide on this lead' })).not.toBeInTheDocument();
    await user.keyboard('a');
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
    expect(leads.some((query) => query.argsOf('update'))).toBe(false);
    await user.keyboard('3');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Deferred' })).toHaveAttribute('aria-checked', 'true'));
    expect(leads.at(-1)?.calls).toContainEqual(['in', 'status', ['deferred']]);
    await user.click(screen.getByRole('radio', { name: 'To verify' }));
    await waitFor(() => expect(leads.at(-1)?.calls).toContainEqual(['in', 'status', ['verify']]));
  });

  it('offers deciding a deferred lead again and shows when it comes back', async () => {
    answers({ leads: ok([reviewLead({ id: 12, status: 'deferred', defer_until: '2027-02-01', decision_note: 'After the show' })]) });
    renderPage('/review?view=deferred');
    await detail();
    expect(screen.getByText('Deferred until 01/02/2027')).toBeInTheDocument();
    expect(screen.getByRole('toolbar', { name: 'Decide on this lead' })).toBeInTheDocument();
  });

  it('filters to my leads, says when nothing matches, and clears', async () => {
    const user = userEvent.setup();
    answers({ leads: ok([SECOND]) });
    renderPage();
    await detail('Galil Foods');
    await user.click(screen.getByRole('radio', { name: 'Mine' }));
    expect(await screen.findByText('No lead matches these filters')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await detail('Galil Foods')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Market' }));
    await user.click(screen.getByRole('menuitem', { name: 'Japan' }));
    expect(screen.getByRole('button', { name: 'Clear the filter: Market' })).toBeInTheDocument();
    expect(options()).toHaveLength(1);
  });

  it('moves with J and K, selects by click, and opens the full card with O', async () => {
    const user = userEvent.setup();
    answers();
    renderPage();
    await detail();
    await user.keyboard('j');
    expect(await detail('Galil Foods')).toBeInTheDocument();
    expect(selectedName()).toContain('Galil Foods');
    await user.keyboard('k');
    expect(await detail()).toBeInTheDocument();
    await user.click(options()[1] as HTMLElement);
    expect(await detail('Galil Foods')).toBeInTheDocument();
    await user.keyboard('o');
    expect(await screen.findByText('Lead page')).toBeInTheDocument();
  });

  it('renders in Hebrew', async () => {
    answers();
    renderPage('/review', 'he');
    await detail();
    expect(screen.getByRole('radio', { name: 'לסקירה' })).toBeInTheDocument();
    expect(within(screen.getByRole('toolbar', { name: 'החלטה על הליד' })).getByRole('button', { name: /^אישור/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'למה עכשיו' })).toBeInTheDocument();
  });
});
