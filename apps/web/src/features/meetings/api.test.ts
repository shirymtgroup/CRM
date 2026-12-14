import { beforeEach, describe, expect, it } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { meetingRow } from '@/test/meetings.ts';
import {
  cancelMeeting, changeMeeting, completeMeeting, endOf, fetchMeetings, leadMeetingsQuery, localDay, meetingDetailQuery, meetingProblems,
  meetingsAhead, meetingState, meetingsQuery, needsSummary, scheduleMeeting, summaryProblems, toSummarizeCountQuery,
} from './api.ts';

const NOW = new Date('2026-12-10T09:00:00Z');
const INPUT = {
  title: '  First call  ', scheduled_at: '2026-12-15T10:30:00.000Z', duration_minutes: 60, location: ' https://meet.example.com/x ',
  contact_ids: [5], person_ids: ['u1'],
};

beforeEach(() => {
  fakeSupabase.rpc.mockResolvedValue({ data: meetingRow(), error: null });
});

describe('meeting states', () => {
  it('says a scheduled meeting whose time has passed needs its summary (R-MEET-10)', () => {
    expect(needsSummary({ status: 'scheduled', scheduled_at: '2026-12-10T08:59:00Z' }, NOW)).toBe(true);
    expect(needsSummary({ status: 'scheduled', scheduled_at: '2026-12-10T09:01:00Z' }, NOW)).toBe(false);
    expect(needsSummary({ status: 'done', scheduled_at: '2026-12-01T09:00:00Z' }, NOW)).toBe(false);
    expect(meetingState({ status: 'scheduled', scheduled_at: '2026-12-01T09:00:00Z' }, NOW)).toBe('toSummarize');
    expect(meetingState({ status: 'scheduled', scheduled_at: '2026-12-11T09:00:00Z' }, NOW)).toBe('scheduled');
    expect(meetingState({ status: 'done', scheduled_at: '2026-12-01T09:00:00Z' }, NOW)).toBe('done');
    expect(meetingState({ status: 'cancelled', scheduled_at: '2026-12-11T09:00:00Z' }, NOW)).toBe('cancelled');
  });

  it('finds the next meeting and the oldest one waiting for a summary', () => {
    const list = [
      { id: 1, status: 'scheduled', scheduled_at: '2026-12-12T09:00:00Z' },
      { id: 2, status: 'scheduled', scheduled_at: '2026-12-11T09:00:00Z' },
      { id: 3, status: 'scheduled', scheduled_at: '2026-12-08T09:00:00Z' },
      { id: 4, status: 'scheduled', scheduled_at: '2026-12-05T09:00:00Z' },
      { id: 5, status: 'cancelled', scheduled_at: '2026-12-10T10:00:00Z' },
    ];
    const ahead = meetingsAhead(list, NOW);
    expect(ahead.next?.id).toBe(2);
    expect(ahead.toSummarize?.id).toBe(4);
    expect(meetingsAhead([], NOW)).toEqual({ next: null, toSummarize: null });
  });

  it('gives the local day and the end of a meeting', () => {
    expect(localDay(new Date(2026, 11, 3, 23, 30))).toBe('2026-12-03');
    expect(endOf({ scheduled_at: '2026-12-10T09:00:00Z', duration_minutes: 90 }).toISOString()).toBe('2026-12-10T10:30:00.000Z');
  });
});

describe('reading meetings', () => {
  it('reads the upcoming meetings, soonest first, and only mine when asked', async () => {
    const { meetings } = answerTables({ meetings: ok([meetingRow()]) });
    expect(await fetchMeetings({ view: 'upcoming', mine: true, userId: 'u1' }, NOW)).toHaveLength(1);
    const calls = meetings[0]?.calls;
    expect(calls).toContainEqual(['eq', 'status', 'scheduled']);
    expect(calls).toContainEqual(['gte', 'scheduled_at', NOW.toISOString()]);
    expect(calls).toContainEqual(['or', 'organizer_id.eq.u1,attendee_person_ids.cs.{u1}']);
    expect(calls).toContainEqual(['order', 'scheduled_at', { ascending: true }]);
    expect(calls).toContainEqual(['limit', 300]);
  });

  it('reads the meetings to summarise and the past ones, everyone’s', async () => {
    const { meetings } = answerTables({ meetings: ok([]) });
    await fetchMeetings({ view: 'summarize', mine: false, userId: 'u1' }, NOW);
    await fetchMeetings({ view: 'past', mine: false, userId: 'u1' }, NOW);
    expect(meetings[0]?.calls).toContainEqual(['lt', 'scheduled_at', NOW.toISOString()]);
    expect(meetings[0]?.argsOf('or')).toBeUndefined();
    expect(meetings[1]?.calls).toContainEqual(['in', 'status', ['done', 'cancelled']]);
    expect(meetings[1]?.calls).toContainEqual(['order', 'scheduled_at', { ascending: false }]);
  });

  it('keys the lists by view and, for mine only, the person', () => {
    expect(meetingsQuery({ view: 'past', mine: false, userId: 'u1' }).queryKey).toEqual(['meetings', 'list', { view: 'past', mine: false, userId: null }]);
    expect(meetingsQuery({ view: 'past', mine: true, userId: 'u1' }).queryKey).toEqual(['meetings', 'list', { view: 'past', mine: true, userId: 'u1' }]);
  });

  it('counts my meetings waiting for a summary for the sidebar', async () => {
    const { meetings } = answerTables({ meetings: ok(null, 2) });
    expect(await runQuery(toSummarizeCountQuery('u1'))).toBe(2);
    expect(meetings[0]?.calls).toContainEqual(['eq', 'status', 'scheduled']);
    expect(meetings[0]?.calls).toContainEqual(['or', 'organizer_id.eq.u1,attendee_person_ids.cs.{u1}']);
  });

  it('reads one meeting with its tasks, a lead’s meetings, and passes on what the database reports', async () => {
    const { meetings } = answerTables({ meetings: ok(meetingRow()) });
    expect((await runQuery(meetingDetailQuery(40)))?.id).toBe(40);
    expect(meetings[0]?.calls).toContainEqual(['eq', 'id', 40]);
    expect(String(meetings[0]?.argsOf('select')?.[0])).toContain('tasks(');
    await runQuery(leadMeetingsQuery(12));
    expect(meetings[1]?.calls).toContainEqual(['eq', 'lead_id', 12]);
    answerTables({ meetings: failed('permission denied for table meetings') });
    await expect(runQuery(leadMeetingsQuery(12))).rejects.toThrow('permission denied');
  });
});

describe('writing meetings', () => {
  it('checks the fields before they are sent', () => {
    expect(meetingProblems(INPUT)).toEqual([]);
    expect(meetingProblems({ title: ' ', scheduled_at: '', duration_minutes: 2, location: 'x'.repeat(201) })).toEqual(['title', 'time', 'duration', 'locationLong']);
    expect(meetingProblems({ ...INPUT, title: 'x'.repeat(201) })).toEqual(['titleLong']);
  });

  it('schedules from a lead, or for a company when there is no lead', async () => {
    await scheduleMeeting({ ...INPUT, lead_id: 12, company_id: 7 });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('schedule_meeting', {
      p_title: 'First call', p_scheduled_at: INPUT.scheduled_at, p_lead_id: 12, p_duration_minutes: 60,
      p_location: 'https://meet.example.com/x', p_contact_ids: [5], p_person_ids: ['u1'],
    });
    await scheduleMeeting({ ...INPUT, lead_id: null, company_id: 7 });
    // Without a lead the meeting is for the company; the argument left out is null in the database.
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('schedule_meeting', expect.objectContaining({ p_company_id: 7 }));
    expect(fakeSupabase.rpc.mock.lastCall?.[1]).not.toHaveProperty('p_lead_id');
  });

  it('changes and cancels a meeting, and passes on a refusal', async () => {
    await changeMeeting(40, INPUT);
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('change_meeting', expect.objectContaining({ p_meeting_id: 40, p_title: 'First call', p_contact_ids: [5] }));
    await cancelMeeting(40, '  ');
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('cancel_meeting', { p_meeting_id: 40 });
    await cancelMeeting(40, ' They moved it ');
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('cancel_meeting', { p_meeting_id: 40, p_reason: 'They moved it' });
    await expect(cancelMeeting(40, 'x'.repeat(1001))).rejects.toThrow('longer than 1000');
    fakeSupabase.rpc.mockResolvedValue({ data: null, error: { message: 'Only a scheduled meeting can be cancelled.' } });
    await expect(cancelMeeting(40, '')).rejects.toThrow('Only a scheduled meeting can be cancelled.');
  });

  it('checks a summary and saves it with its tasks in one go', async () => {
    const task = { description: ' Send the quote ', assignee_id: 'u1', due_date: '', is_client_commitment: false };
    expect(summaryProblems({ summary: '', decisions: '', tasks: [{ ...task, description: '', assignee_id: '' }], stage: null }))
      .toEqual(['summary', 'taskDescription', 'taskAssignee']);
    expect(summaryProblems({ summary: 'Good', decisions: '', tasks: [task], stage: null })).toEqual([]);

    await completeMeeting(40, { summary: ' Good ', decisions: ' ', tasks: [task, { ...task, due_date: '2026-12-20', is_client_commitment: true }], stage: null });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('complete_meeting', {
      p_meeting_id: 40, p_summary: 'Good',
      p_tasks: [
        { description: 'Send the quote', assignee_id: 'u1', due_date: null, is_client_commitment: false },
        { description: 'Send the quote', assignee_id: 'u1', due_date: '2026-12-20', is_client_commitment: true },
      ],
    });
    await completeMeeting(40, { summary: 'Good', decisions: 'Pilot first', tasks: [], stage: 'quote' });
    expect(fakeSupabase.rpc).toHaveBeenLastCalledWith('complete_meeting', { p_meeting_id: 40, p_summary: 'Good', p_decisions: 'Pilot first', p_tasks: [], p_stage: 'quote' });
  });
});
