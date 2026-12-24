import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok, type FakeAnswer } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { DANA, OFFERINGS, SHIR, reviewLead } from '@/test/reviewLeads.ts';
import { WeeklyReviewPage } from './WeeklyReviewPage.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

const FIRST = reviewLead({ id: 12 });
const SECOND = reviewLead({ id: 13, companyName: 'Galil Foods', subsector_fit: 'unknown', owner_id: DANA.id, owner: DANA, flags: ['weak_evidence'] });
const answers = (leads: FakeAnswer = ok([SECOND, FIRST])) => answerTables({ leads, offerings: ok(OFFERINGS), profiles: ok([SHIR, DANA]) });

function FullList() {
  return <p>Full list {useLocation().search}</p>;
}
function renderPage(route = '/review', language: 'en' | 'he' = 'en') {
  return renderWithProviders(
    <Routes>
      <Route path="/review" element={<WeeklyReviewPage />} />
      <Route path="/review/list" element={<FullList />} />
    </Routes>,
    { route, language },
  );
}
const company = (name: string) => screen.findByRole('heading', { level: 2, name });
const click = async (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(await screen.findByRole('button', { name }));

beforeEach(() => { fakeSupabase.rpc.mockResolvedValue({ data: {}, error: null }); });

describe('WeeklyReviewPage (R-VIEW-08)', () => {
  it('starts with how many wait, and goes over one person\'s companies when asked', async () => {
    const user = userEvent.setup();
    answers();
    renderPage();
    expect(await screen.findByText('2 companies wait for a decision')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Dana/ }));
    expect(screen.getByText('One company waits for a decision')).toBeInTheDocument();
    await click(user, 'Start');
    expect(await company('Galil Foods')).toBeInTheDocument();
  });

  it('saves nothing at the first click, then gives a fitting company to the chosen person and moves on', async () => {
    const user = userEvent.setup();
    answers();
    renderPage();
    await click(user, 'Start');
    await company('AquaPure Systems');
    await click(user, 'It fits');
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
    await click(user, 'Dana');
    expect(await company('Galil Foods')).toBeInTheDocument();
    expect(fakeSupabase.rpc.mock.calls).toEqual([
      ['assign_lead', { p_lead_id: 12, p_owner_id: 'u2' }], ['decide_lead', { p_lead_id: 12, p_decision: 'accept' }],
    ]);
    await click(user, 'Summary');
    const fits = within(screen.getByRole('region', { name: 'It fits' }));
    expect(fits.getByRole('link', { name: 'AquaPure Systems' })).toHaveAttribute('href', '/leads/12');
    expect(fits.getByRole('link', { name: 'Open the lead flow' })).toHaveAttribute('href', '/flow');
    expect(fits.getByText('Dana')).toBeInTheDocument();
    expect(screen.getByText(/^One company was left/)).toBeInTheDocument();
  });

  it('opens a check with the open question filled in, and asks for one when it is emptied', async () => {
    const user = userEvent.setup();
    answers();
    renderPage();
    await click(user, 'Start');
    await click(user, 'Check first');
    const note = screen.getByRole('textbox', { name: /What to check/ });
    expect(note).toHaveValue('revenue');
    await user.clear(note);
    await click(user, 'Shir');
    expect(screen.getByText('This decision needs a note.')).toBeInTheDocument();
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();
    await user.type(note, 'Who decides');
    await click(user, 'Shir');
    // It is already Shir's, so nobody is assigned again.
    await waitFor(() => expect(fakeSupabase.rpc.mock.calls).toEqual([['decide_lead', { p_lead_id: 12, p_decision: 'verify', p_note: 'Who decides' }]]));
  });

  it('keeps the reason of a company that does not fit', async () => {
    const user = userEvent.setup();
    answers();
    renderPage();
    await click(user, 'Start');
    await click(user, 'Not a fit');
    await click(user, 'Other');
    expect(screen.getByText('This decision needs a note.')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /Reason in your words/ }), 'Too small');
    await click(user, 'Other');
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('decide_lead', { p_lead_id: 12, p_decision: 'reject', p_reason: 'other', p_note: 'Too small' }));
  });

  it('stays on the company and says why when the database refuses', async () => {
    const user = userEvent.setup();
    answers();
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'This lead was already decided.' } });
    renderPage();
    await click(user, 'Start');
    await click(user, 'It fits');
    await click(user, 'Shir');
    expect(await screen.findByText(/This lead was already decided\./)).toBeInTheDocument();
    expect(await company('AquaPure Systems')).toBeInTheDocument();
  });

  it('moves with the arrow keys, mirrored in Hebrew', async () => {
    const user = userEvent.setup();
    answers();
    renderPage('/review', 'he');
    await click(user, 'להתחיל');
    await company('AquaPure Systems');
    await user.keyboard('{ArrowLeft}');
    expect(await company('Galil Foods')).toBeInTheDocument();
    await user.keyboard('{ArrowRight}');
    expect(await company('AquaPure Systems')).toBeInTheDocument();
  });

  it('says so when nothing waits, shows an error, and sends the old views to the full list', async () => {
    answers(ok([]));
    const empty = renderPage();
    expect(await screen.findByText('Nothing to review')).toBeInTheDocument();
    empty.unmount();
    answers(failed('permission denied for table leads'));
    const broken = renderPage();
    expect(await screen.findByText('permission denied for table leads')).toBeInTheDocument();
    broken.unmount();
    renderPage('/review?view=rejected');
    expect(screen.getByText('Full list ?view=rejected')).toBeInTheDocument();
  });
});
