import { describe, expect, it } from 'vitest';
import { assembleBoard, followupSettings } from '@/features/flow/index.ts';
import type { TaskWithCompany } from '@/features/tasks/index.ts';
import { FLOW_NOW, FLOW_ROWS, FLOW_SETTINGS, flowRow } from '@/test/flowRows.ts';
import { meetingRow } from '@/test/meetings.ts';
import { todayLists, todayTiles } from './todayItems.ts';

const TODAY = '2026-12-09';
const board = (rows = FLOW_ROWS) => assembleBoard(rows, followupSettings(FLOW_SETTINGS), FLOW_NOW);
const task = (id: number, dueDate: string | null): TaskWithCompany => ({
  id, description: `Task ${id}`, due_date: dueDate, done: false, assignee_id: 'u1', is_client_commitment: false, company_id: 101,
  company: { id: 101, name: 'Arava' },
} as TaskWithCompany);
const meeting = (id: number, status: string, at: string) => ({ id, status, scheduled_at: at, created_at: '2026-12-01T08:00:00+00:00', lead_id: null });

describe('todayLists', () => {
  it('puts each row under its heading, by date, and counts what waits for me', () => {
    const lists = todayLists(board(), [task(1, '2026-12-01'), task(2, TODAY), task(3, '2026-12-16'), task(4, '2026-12-17'), task(5, null)], TODAY);
    expect(lists.overdue.map((item) => item.key)).toEqual(['task-1', 'card-1']);
    expect(lists.today.map((item) => item.key)).toEqual(['card-5', 'review', 'task-2']);
    expect(lists.week.map((item) => item.key)).toEqual(['task-3']);
    expect(lists.later?.key).toBe('task-4');
    expect(lists.needsMe).toBe(6);
  });

  it('lists a coming meeting without counting it, and a meeting without a summary as overdue', () => {
    const rows = [
      flowRow(8, 'Coming', {}, { meetings: [meeting(1, 'scheduled', '2026-12-11T09:00:00+00:00')] }),
      flowRow(9, 'Ended', {}, { meetings: [meeting(2, 'scheduled', '2026-12-08T09:00:00+00:00')] }),
    ];
    const lists = todayLists(board(rows), [], TODAY);
    expect(lists.overdue.map((item) => item.key)).toEqual(['card-9']);
    expect(lists.week.map((item) => item.key)).toEqual(['card-8']);
    expect(lists.needsMe).toBe(1);
    expect(todayTiles(board(rows), TODAY)).toMatchObject({ meetings: 1, nextMeetingAt: '2026-12-11T09:00:00.000Z' });
  });

  it('lists my meetings no card shows: a coming one without counting it, one without a summary as overdue', () => {
    const rows = [flowRow(8, 'Coming', {}, { meetings: [meeting(1, 'scheduled', '2026-12-11T09:00:00+00:00')] })];
    const mine = [
      meetingRow({ id: 1, scheduled_at: '2026-12-11T09:00:00+00:00' }),
      meetingRow({ id: 30, scheduled_at: '2026-12-12T09:00:00+00:00', lead_id: null, lead: null }),
      meetingRow({ id: 31, scheduled_at: '2026-12-07T09:00:00+00:00' }),
      meetingRow({ id: 32, scheduled_at: '2026-12-13T09:00:00+00:00', status: 'cancelled' }),
    ];
    const lists = todayLists(board(rows), [], TODAY, mine, FLOW_NOW);
    expect(lists.overdue.map((item) => item.key)).toEqual(['meeting-31']);
    expect(lists.week.map((item) => item.key)).toEqual(['card-8', 'meeting-30']);
    expect(lists.needsMe).toBe(1);
    expect(todayTiles(board(rows), TODAY, mine, FLOW_NOW)).toMatchObject({ meetings: 2, nextMeetingAt: '2026-12-11T09:00:00.000Z' });
  });

  it('is empty when nothing has a date in the coming week', () => {
    expect(todayLists([], [task(4, '2027-02-01')], TODAY)).toMatchObject({ overdue: [], today: [], week: [], needsMe: 0, later: { key: 'task-4' } });
  });
});

describe('todayTiles', () => {
  it('counts the cards to review, the ones waiting for a reply and the follow-ups that are due', () => {
    expect(todayTiles(board(), TODAY)).toEqual({ review: 1, waiting: 1, followupsDue: 0, meetings: 0, nextMeetingAt: null });
  });
});
