import { describe, expect, it } from 'vitest';
import { assembleBoard, followupSettings } from '@/features/flow/index.ts';
import type { TaskWithCompany } from '@/features/tasks/index.ts';
import { FLOW_NOW, FLOW_ROWS, FLOW_SETTINGS, flowRow } from '@/test/flowRows.ts';
import { meetingRow } from '@/test/meetings.ts';
import { onlyMine, personOf, todayLists } from './todayItems.ts';

const TODAY = '2026-12-09';
const board = (rows = FLOW_ROWS) => assembleBoard(rows, followupSettings(FLOW_SETTINGS), FLOW_NOW);
const task = (id: number, dueDate: string | null): TaskWithCompany => ({
  id, description: `Task ${id}`, due_date: dueDate, done: false, assignee_id: 'u1', is_client_commitment: false, company_id: 101,
  company: { id: 101, name: 'Arava' },
} as TaskWithCompany);
const meeting = (id: number, status: string, at: string) => ({ id, status, scheduled_at: at, created_at: '2026-12-01T08:00:00+00:00', lead_id: null, kind: null });

describe('todayLists', () => {
  it('puts each row under its heading, by date, and counts what waits for me', () => {
    const lists = todayLists({
      cards: board(), tasks: [task(1, '2026-12-01'), task(2, TODAY), task(3, '2026-12-16'), task(4, '2026-12-17'), task(5, null)], today: TODAY,
    });
    expect(lists.overdue.map((item) => item.key)).toEqual(['task-1', 'card-1']);
    expect(lists.today.map((item) => item.key)).toEqual(['task-2', 'card-5', 'review']);
    expect(lists.week.map((item) => item.key)).toEqual(['task-3']);
    expect(lists.later?.key).toBe('task-4');
    expect(lists.waiting).toBe(6);
  });

  it('lists a coming meeting without counting it, and a meeting without a summary as overdue', () => {
    const rows = [
      flowRow(8, 'Coming', {}, { meetings: [meeting(1, 'scheduled', '2026-12-11T09:00:00+00:00')] }),
      flowRow(9, 'Ended', {}, { meetings: [meeting(2, 'scheduled', '2026-12-08T09:00:00+00:00')] }),
    ];
    const lists = todayLists({ cards: board(rows), tasks: [], today: TODAY });
    expect(lists.overdue.map((item) => item.key)).toEqual(['card-9']);
    expect(lists.week.map((item) => item.key)).toEqual(['card-8']);
    expect(lists.waiting).toBe(1);
  });

  it('lists my meetings no card shows: a coming one without counting it, one without a summary as overdue', () => {
    const rows = [flowRow(8, 'Coming', {}, { meetings: [meeting(1, 'scheduled', '2026-12-11T09:00:00+00:00')] })];
    const mine = [
      meetingRow({ id: 1, scheduled_at: '2026-12-11T09:00:00+00:00' }),
      meetingRow({ id: 30, scheduled_at: '2026-12-12T09:00:00+00:00', lead_id: null, lead: null }),
      meetingRow({ id: 31, scheduled_at: '2026-12-07T09:00:00+00:00' }),
      meetingRow({ id: 32, scheduled_at: '2026-12-13T09:00:00+00:00', status: 'cancelled' }),
    ];
    const lists = todayLists({ cards: board(rows), tasks: [], today: TODAY, meetings: mine, now: FLOW_NOW });
    expect(lists.overdue.map((item) => item.key)).toEqual(['meeting-31']);
    expect(lists.week.map((item) => item.key)).toEqual(['card-8', 'meeting-30']);
    expect(lists.waiting).toBe(1);
  });

  it('lists a coming meeting on its own day, also when a task of the company is due before it', () => {
    const rows = [flowRow(8, 'Coming', {}, {
      meetings: [meeting(1, 'scheduled', '2026-12-11T09:00:00+00:00')],
      tasks: [{ id: 1, description: 'Send the deck', due_date: '2026-12-08', done: false }],
    })];
    const lists = todayLists({ cards: board(rows), tasks: [], today: TODAY });
    expect(lists.overdue).toEqual([]);
    expect(lists.week).toMatchObject([{ key: 'card-8', day: '2026-12-11' }]);
  });

  it('puts the drafts that no card asks for in one row of today', () => {
    const lists = todayLists({ cards: [], tasks: [], today: TODAY, drafts: [{ id: 30, lead_id: null }, { id: 31, lead_id: 99 }] });
    expect(lists.today).toMatchObject([{ kind: 'drafts', count: 2 }]);
    expect(lists.waiting).toBe(2);
  });

  it('gathers the leads before their first message without a date in one row', () => {
    const lists = todayLists({ cards: board([flowRow(8, 'One'), flowRow(9, 'Two')]), tasks: [], today: TODAY });
    expect(lists.today).toMatchObject([{ kind: 'prepare', count: 2 }]);
    expect(lists.waiting).toBe(2);
  });

  it('says a step once when its date is that of a task listed too', () => {
    const rows = [flowRow(8, 'Kornit', { stage: 'meeting' }, { tasks: [{ id: 1, description: 'Call', due_date: TODAY, done: false }] })];
    expect(todayLists({ cards: board(rows), tasks: [task(1, TODAY)], today: TODAY }).today.map((item) => item.key)).toEqual(['task-1']);
  });

  it('lists a late follow-up under Overdue from the day it was due, after late tasks', () => {
    const rows = [flowRow(8, 'Quiet', { approach_step: 'email_sent' }, { outbound: [{ occurred_at: '2026-12-01T09:00:00+00:00', channel: 'email' }] })];
    const lists = todayLists({ cards: board(rows), tasks: [task(1, '2026-12-08')], today: TODAY });
    expect(lists.overdue).toMatchObject([{ key: 'task-1' }, { key: 'card-8', day: '2026-12-06' }]);
  });

  it('keeps only what is one person\'s, and names whose a row is', () => {
    const sources = {
      cards: board([flowRow(8, 'Mine'), flowRow(9, 'Hers', { owner_id: 'u2', owner: { display_name: 'Dana' } })]),
      tasks: [task(1, TODAY), { ...task(2, TODAY), assignee_id: 'u2', assignee: { id: 'u2', display_name: 'Dana' } }],
      meetings: [meetingRow({ id: 1, organizer_id: 'u2', attendee_person_ids: ['u1'] }), meetingRow({ id: 2, organizer_id: 'u2', attendee_person_ids: [] })],
    };
    const mine = onlyMine(sources, 'u1');
    expect([mine.cards.map(({ id }) => id), mine.tasks.map(({ id }) => id), mine.meetings.map(({ id }) => id)]).toEqual([[8], [1], [1]]);
    expect(todayLists({ ...sources, meetings: [], today: TODAY }).today.map(personOf)).toEqual([null, 'Dana', null]);
  });

  it('is empty when nothing has a date in the coming week', () => {
    expect(todayLists({ cards: [], tasks: [task(4, '2027-02-01')], today: TODAY })).toMatchObject({ overdue: [], today: [], week: [], waiting: 0, later: { key: 'task-4' } });
  });
});
