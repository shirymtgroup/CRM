import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTables, failed, ok, type FakeAnswer } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { answerMeetings, meetingDetail, meetingRow } from '@/test/meetings.ts';
import { setMediaQuery } from '@/test/matchMedia.ts';
import { renderWithProviders } from '@/test/render.tsx';
import { MeetingsPage } from './MeetingsPage.tsx';

vi.mock('@/features/auth/index.ts', () => ({ useProfile: () => ({ id: 'u1', email: 'shir@example.com', display_name: 'Shir' }) }));

const SHIR = { id: 'u1', display_name: 'Shir' };
const COMING = meetingRow();
const LATER = meetingRow({ id: 42, title: 'Quote walk-through', scheduled_at: '2026-12-16T13:00:00+00:00', location: 'Their office, Pune',
  company: { id: 8, name: 'Blue River' }, lead: null, lead_id: null, company_id: 8 });

type Table = 'meetings' | 'contacts' | 'profiles' | 'leads' | 'companies' | 'tasks' | 'activities';
const answers = (changes: Partial<Record<Table, FakeAnswer>> = {}) => answerTables<Table>({
  meetings: ok([COMING, LATER], 1), contacts: ok([]), profiles: ok([SHIR]), leads: ok([]), companies: ok([]), tasks: ok([]), activities: ok([]), ...changes,
});
const renderPage = (route = '/meetings', language: 'en' | 'he' = 'en') => renderWithProviders(<MeetingsPage />, { route, language });
const listCalls = (queries: { calls: unknown[][] }[]) => queries.filter((query) => query.calls.some(([method]) => method === 'limit'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T09:00:00+00:00'));
});
afterEach(() => vi.useRealTimers());

describe('MeetingsPage', () => {
  it('lists my upcoming meetings grouped by day, with where and who', async () => {
    const { meetings } = answers();
    renderPage();
    expect(await screen.findByText('AquaPure Systems')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Meetings' })).toBeInTheDocument();
    expect(screen.getByText('Tomorrow')).toBeInTheDocument();
    expect(screen.getByText('Blue River')).toBeInTheDocument();
    expect(screen.getByText('Online')).toBeInTheDocument();
    expect(screen.getByText('Their office, Pune')).toBeInTheDocument();
    expect(screen.getAllByText('Noa Levi, Shir', { exact: false }).length).toBeGreaterThan(0);
    const [list] = listCalls(meetings);
    expect(list?.calls).toContainEqual(['or', 'organizer_id.eq.u1,attendee_person_ids.cs.{u1}']);
    expect(list?.calls).toContainEqual(['eq', 'status', 'scheduled']);
    expect(screen.getByRole('radio', { name: /To summarize/ })).toHaveTextContent('1');
  });

  it('switches to everyone’s meetings, to the ones to summarise and to past ones, and searches', async () => {
    const user = userEvent.setup();
    const { meetings } = answers();
    renderPage();
    await screen.findByText('AquaPure Systems');
    await user.click(screen.getByRole('radio', { name: 'Everyone’s' }));
    await waitFor(() => expect(listCalls(meetings).some((query) => !query.calls.some(([method]) => method === 'or'))).toBe(true));
    await user.click(screen.getByRole('radio', { name: 'Past' }));
    await waitFor(() => expect(listCalls(meetings).some((query) => query.calls.some(([method]) => method === 'in'))).toBe(true));

    await user.type(screen.getByRole('searchbox', { name: 'Search meetings' }), 'blue');
    await waitFor(() => expect(screen.queryByText('AquaPure Systems')).not.toBeInTheDocument());
    expect(screen.getByText('Blue River')).toBeInTheDocument();
    await user.clear(screen.getByRole('searchbox', { name: 'Search meetings' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search meetings' }), 'nothing like it');
    expect(await screen.findByText('No meeting matches the search')).toBeInTheDocument();
  });

  it('says so when there is nothing, and shows what the database reports', async () => {
    answers({ meetings: ok([], 0) });
    const first = renderPage();
    expect(await screen.findByText('No meetings booked')).toBeInTheDocument();
    first.unmount();
    answers({ meetings: failed('permission denied for table meetings') });
    renderPage();
    expect(await screen.findByText(/permission denied for table meetings/)).toBeInTheDocument();
  });

  it('opens a meeting to summarise and saves the summary with a follow-up task', async () => {
    const user = userEvent.setup();
    const passed = meetingRow({ scheduled_at: '2026-12-09T10:00:00+00:00' });
    answers();
    answerMeetings([passed], meetingDetail(passed));
    fakeSupabase.rpc.mockResolvedValue({ data: { ...passed, status: 'done' }, error: null });
    renderPage('/meetings?view=summarize');
    await user.click(await screen.findByRole('button', { name: 'Summarize' }));
    const panel = within(await screen.findByRole('complementary', { name: 'AquaPure Systems' }));
    expect(panel.getByText('Needs a summary')).toBeInTheDocument();

    await user.click(panel.getByRole('button', { name: /^Save summary/ }));
    expect(panel.getByText('Write what happened')).toBeInTheDocument();
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();

    await user.type(panel.getByLabelText(/^What happened/), 'They want a pilot.');
    await user.type(panel.getByLabelText(/^Decisions/), 'Pilot in Pune');
    await user.click(panel.getByRole('button', { name: 'Add task' }));
    await user.type(panel.getByLabelText(/^What needs doing, task 1/), 'Send the pilot quote');
    await user.selectOptions(panel.getByLabelText(/^Who does task 1/), 'u1');
    await user.selectOptions(panel.getByLabelText(/^Outcome for the lead/), 'quote');
    await user.click(panel.getByRole('button', { name: /^Save summary/ }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('complete_meeting', {
      p_meeting_id: 40, p_summary: 'They want a pilot.', p_decisions: 'Pilot in Pune', p_stage: 'quote',
      p_tasks: [{ description: 'Send the pilot quote', assignee_id: 'u1', due_date: null, is_client_commitment: false }],
    }));
    expect(await screen.findByText('Summary saved, tasks created: 1')).toBeInTheDocument();
  });

  it('shows a done meeting with its summary, decisions and tasks, and no way to change it', async () => {
    const done = meetingDetail({
      status: 'done', scheduled_at: '2026-12-03T10:00:00+00:00', summary: 'They want a pilot.', decisions: 'Pilot first\nPrice in USD',
      tasks: [{ id: 9, description: 'Send the pilot quote', due_date: '2026-12-20', done: false, is_client_commitment: false, assignee: SHIR }],
    });
    answers();
    answerMeetings([done], done);
    renderPage('/meetings?view=past&meeting=40');
    const panel = within(await screen.findByRole('complementary', { name: 'AquaPure Systems' }));
    expect(await panel.findByText('They want a pilot.')).toBeInTheDocument();
    expect(panel.getByText('Price in USD')).toBeInTheDocument();
    expect(panel.getByText('Send the pilot quote')).toBeInTheDocument();
    expect(panel.queryByRole('button', { name: 'Reschedule' })).not.toBeInTheDocument();
    expect(panel.queryByRole('button', { name: 'Cancel meeting' })).not.toBeInTheDocument();
  });

  it('cancels a coming meeting with a reason, and shows a refusal', async () => {
    const user = userEvent.setup();
    answers();
    answerMeetings([COMING]);
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Only a scheduled meeting can be cancelled.' } });
    renderPage('/meetings?meeting=40');
    const panel = within(await screen.findByRole('complementary', { name: 'AquaPure Systems' }));
    await user.click(await panel.findByRole('button', { name: 'Cancel meeting' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Cancel this meeting?' }));
    await user.type(dialog.getByLabelText(/^Why/), 'They moved it');
    await user.click(dialog.getByRole('button', { name: 'Cancel meeting' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('cancel_meeting', { p_meeting_id: 40, p_reason: 'They moved it' }));
    expect(await dialog.findByText('Only a scheduled meeting can be cancelled.')).toBeInTheDocument();
  });

  it('reschedules a coming meeting', async () => {
    const user = userEvent.setup();
    answers({ contacts: ok([{ id: 5, company_id: 7, full_name: 'Noa Levi', job_title: 'VP Sales', status: 'confirmed' }]) });
    answerMeetings([COMING]);
    fakeSupabase.rpc.mockResolvedValue({ data: COMING, error: null });
    renderPage('/meetings?meeting=40');
    const panel = within(await screen.findByRole('complementary', { name: 'AquaPure Systems' }));
    await user.click(await panel.findByRole('button', { name: 'Reschedule' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Reschedule the meeting' }));
    expect(dialog.getByLabelText(/^Purpose/)).toHaveValue('First call about distribution');
    await user.selectOptions(dialog.getByLabelText(/^Length/), '90');
    await user.click(dialog.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('change_meeting', expect.objectContaining({
      p_meeting_id: 40, p_title: 'First call about distribution', p_duration_minutes: 90, p_person_ids: ['u1'],
    })));
  });

  it('schedules a meeting from anywhere: company first, then purpose and time', async () => {
    const user = userEvent.setup();
    answers({ companies: ok([{ id: 7, name: 'AquaPure Systems' }]) });
    // The page opens the new meeting's panel after scheduling: the detail read must answer one meeting, not the list.
    answerMeetings([COMING, LATER]);
    renderPage();
    await screen.findByText('Blue River');
    await user.keyboard('n');
    const dialog = within(await screen.findByRole('dialog', { name: 'Schedule a meeting' }));
    await user.click(dialog.getByRole('button', { name: 'Schedule' }));
    expect(dialog.getByText('Choose the company')).toBeInTheDocument();
    expect(fakeSupabase.rpc).not.toHaveBeenCalled();

    await user.type(dialog.getByLabelText(/^Company/), 'aqua');
    await user.click(await dialog.findByRole('button', { name: 'AquaPure Systems' }));
    await user.type(dialog.getByLabelText(/^Purpose/), 'Intro call');
    fireEvent.change(dialog.getByLabelText(/^Date/), { target: { value: '2026-12-15' } });
    fireEvent.change(dialog.getByLabelText(/^Time/), { target: { value: '10:30' } });
    await user.click(dialog.getByRole('radio', { name: 'Phone call' }));
    await user.type(dialog.getByLabelText(/^Place or link/), 'Zoom');
    fakeSupabase.rpc.mockResolvedValue({ data: { ...COMING, title: 'Intro call' }, error: null });
    await user.click(dialog.getByRole('button', { name: 'Schedule' }));
    await waitFor(() => expect(fakeSupabase.rpc).toHaveBeenCalledWith('schedule_meeting', expect.objectContaining({
      p_title: 'Intro call', p_company_id: 7, p_location: 'Zoom', p_person_ids: ['u1'], p_contact_ids: [], p_kind: 'phone',
    })));
    await waitFor(() => expect(screen.getByText('Meeting scheduled: Intro call')).toBeInTheDocument());
    expect(await screen.findByRole('complementary', { name: 'AquaPure Systems' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Schedule a meeting' })).not.toBeInTheDocument();
  });

  it('renders in Hebrew', async () => {
    answers();
    renderPage('/meetings', 'he');
    expect(await screen.findByRole('heading', { level: 1, name: 'פגישות' })).toBeInTheDocument();
    expect(await screen.findByText('מחר')).toBeInTheDocument();
  });

  describe('the week', () => {
    const TASK = { id: 71, description: 'Send the deck', company_id: 7, lead_id: null, assignee_id: 'u1', due_date: '2026-12-10', done: false, is_client_commitment: false, via_agent: false,
      created_at: '2026-12-01T09:00:00+00:00', company: { id: 7, name: 'AquaPure Systems' }, lead: null, assignee: SHIR };
    const blockOf = (company: string) => screen.findByRole('button', { name: new RegExp(`${company}.*Scheduled`) });

    it('shows my meetings on their day with the tasks due, and goes a week back and forth', async () => {
      const user = userEvent.setup();
      const { meetings } = answers({ tasks: ok([TASK]) });
      renderPage('/meetings?view=week');
      expect(await blockOf('AquaPure Systems')).toBeInTheDocument();
      expect(within(screen.getByRole('list', { name: 'Friday 11 December' })).getByRole('button', { name: /AquaPure Systems/ })).toBeInTheDocument();
      expect(within(screen.getByRole('list', { name: 'Tasks due: Today' })).getByRole('button', { name: 'Send the deck' })).toBeInTheDocument();
      // The meeting of the 16th is in the next week: the database leaves it out, and so does the grid.
      expect(screen.queryByRole('button', { name: /Blue River/ })).not.toBeInTheDocument();
      expect(screen.getByText('6 Dec – 12 Dec')).toBeInTheDocument();
      const week = listCalls(meetings).at(-1);
      expect(week?.calls).toContainEqual(['in', 'status', ['scheduled', 'done']]);
      expect(week?.calls).toContainEqual(['or', 'organizer_id.eq.u1,attendee_person_ids.cs.{u1}']);

      await user.click(screen.getByRole('button', { name: 'Next week' }));
      expect(await blockOf('Blue River')).toBeInTheDocument();
      expect(screen.getByText('13 Dec – 19 Dec')).toBeInTheDocument();
      fireEvent.keyDown(window, { key: '[' });
      expect(await screen.findByText('6 Dec – 12 Dec')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'This week' })).not.toBeInTheDocument();
    });

    it('an empty half hour starts a new meeting there', async () => {
      const user = userEvent.setup();
      answers();
      const { container } = renderPage('/meetings?view=week');
      await blockOf('AquaPure Systems');
      await user.click(container.querySelector('[data-slot="2026-12-09T14:30"]') as HTMLElement);
      const dialog = within(screen.getByRole('dialog', { name: 'Schedule a meeting' }));
      expect(dialog.getByLabelText(/^Date/)).toHaveValue('2026-12-09');
      expect(dialog.getByLabelText(/^Time/)).toHaveValue('14:30');
    });

    it('opens a task to edit', async () => {
      const user = userEvent.setup();
      answers({ tasks: ok([TASK]) });
      renderPage('/meetings?view=week');
      await user.click(await screen.findByRole('button', { name: 'Send the deck' }));
      expect(screen.getByRole('dialog', { name: 'Edit task' })).toBeInTheDocument();
    });

    it('is a list by day on a phone', async () => {
      setMediaQuery('(max-width: 767px)', true);
      answers({ tasks: ok([TASK]) });
      renderPage('/meetings?view=week', 'he');
      expect(await screen.findByRole('region', { name: 'מחר' })).toHaveTextContent('AquaPure Systems');
      expect(screen.getByRole('region', { name: 'היום' })).toHaveTextContent('Send the deck');
    });

    it('says what the database reports', async () => {
      answers({ meetings: failed('permission denied for table meetings') });
      renderPage('/meetings?view=week');
      expect(await screen.findByText(/permission denied for table meetings/)).toBeInTheDocument();
    });
  });

  it('prepares for a coming meeting: how to reach them, what is open with them, and what happened last', async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    answers({
      contacts: ok([{ id: 5, full_name: 'Noa Levi', job_title: 'VP Sales', email: 'noa@aquapure.example', phone: null, linkedin_url: null, opted_out_at: null }, { id: 6, full_name: 'Not Coming', job_title: null }]),
      tasks: ok([{ id: 1, description: 'Send us the price list', done: false, is_client_commitment: true, due_date: '2026-12-08', assignee: null }, { id: 2, description: 'Old one', done: true, due_date: null }]),
      activities: ok([{ id: 1, channel: 'call', summary: 'Short intro call', occurred_at: '2026-12-08T09:00:00+00:00', via_agent: false, user: SHIR, contact: null }]),
    });
    answerMeetings([COMING]);
    renderPage('/meetings?meeting=40');
    const panel = within(await screen.findByRole('complementary', { name: 'AquaPure Systems' }));
    expect(await panel.findByRole('link', { name: 'Write an e-mail to Noa Levi' })).toHaveAttribute('href', 'mailto:noa@aquapure.example');
    expect(panel.queryByText('Not Coming')).not.toBeInTheDocument();
    expect(within(panel.getByRole('list', { name: 'Still open with them' })).getAllByRole('listitem')).toHaveLength(1);
    expect(await panel.findByText('Short intro call')).toBeInTheDocument();
    await user.click(panel.getByRole('button', { name: 'Add to my calendar' }));
    await user.click(screen.getByRole('menuitem', { name: 'Google Calendar' }));
    expect(open).toHaveBeenCalledWith(expect.stringContaining('dates=20261211T100000Z%2F20261211T110000Z'), '_blank', 'noopener,noreferrer');
  });
});
