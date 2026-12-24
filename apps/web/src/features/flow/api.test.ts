import { describe, expect, it } from 'vitest';
import { answerTables, failed, ok, runQuery } from '@/test/fakeQuery.ts';
import {
  DEFAULT_FOLLOWUP_SETTINGS, assembleBoard, boardCardFor, fetchLeadFlowBoard, flowInputFor, followupSettings, isHiddenAsExcluded,
  leadFlowBoardQuery, leadFlowCardQuery, needsYou, setNextStepDate,
} from './api.ts';
import type { FlowBoardRow } from './types.ts';

const NOW = new Date('2026-12-09T12:00:00.000Z');
const SETTINGS = { max_followups: 2, followup_after_days: 5 };

type Company = FlowBoardRow['company'];
type Draft = FlowBoardRow['drafts'][number];
type Contact = Company['contacts'][number];
type Meeting = Company['meetings'][number];

/** An open lead at the first stage with nothing around it; each test adds what it is about. Dates are written the way the database answers. */
function row(changes: Partial<Omit<FlowBoardRow, 'company'>> = {}, company: Partial<Company> = {}): FlowBoardRow {
  return {
    id: 1, company_id: 7, status: 'open', stage: 'approach', owner_id: 'u1', created_at: '2026-11-01T08:00:00+00:00',
    decided_at: '2026-11-02T08:00:00+00:00', replied_at: null, stage_changed_at: '2026-11-02T08:00:00+00:00', closed_at: null, close_reason: null,
    close_note: null, approach_step: null, target_country: 'Japan', need_type: 'market_entry_distribution', business_need: 'A distributor in Japan', deal_model: 'retainer',
    expected_value_usd: 20000,
    owner: { display_name: 'Shir' },
    company: { id: 7, name: 'Arava', kind: 'company', general_email: null, general_phone: null, contacts: [], meetings: [], tasks: [], outbound: [], excluded: [], ...company },
    drafts: [],
    ...changes,
  };
}

/** A lead closed on 5 Dec. */
const closed = (changes: Partial<FlowBoardRow> = {}): Partial<FlowBoardRow> => ({
  status: 'lost', closed_at: '2026-12-05T08:00:00+00:00', close_reason: 'no_answer', close_note: 'three tries', ...changes,
});
const draft = (changes: Partial<Draft> = {}): Draft => ({
  id: 30, kind: 'first_approach', status: 'pending', channel: 'email', contact_id: 5, created_at: '2026-11-03T08:00:00+00:00', sent_at: null, ...changes,
});
const contact = (changes: Partial<Contact> = {}): Contact => ({
  id: 5, full_name: 'Dana Levi', job_title: 'VP Sales', email: 'dana@example.com', phone: null, linkedin_url: null, verified: false,
  opted_out_at: null, status: 'confirmed', ...changes,
});
const meeting = (changes: Partial<Meeting> = {}): Meeting => ({
  id: 40, status: 'scheduled', scheduled_at: '2026-12-20T09:00:00+00:00', created_at: '2026-11-10T08:00:00+00:00', lead_id: 1, kind: null, ...changes,
});

describe('followupSettings', () => {
  it('reads the two limits from the settings rows', () => {
    expect(followupSettings([{ key: 'max_followups', value: '2' }, { key: 'followup_after_days', value: '10' }, { key: 'stale_days', value: '14' }]))
      .toEqual({ max_followups: 2, followup_after_days: 10 });
  });

  it('falls back to the defaults when a value is missing or not a whole number', () => {
    expect(followupSettings([])).toEqual(DEFAULT_FOLLOWUP_SETTINGS);
    expect(followupSettings([{ key: 'max_followups', value: 'many' }, { key: 'followup_after_days', value: '-1' }])).toEqual(DEFAULT_FOLLOWUP_SETTINGS);
    expect(followupSettings([{ key: 'followup_after_days', value: '' }, { key: 'max_followups', value: '1.5' }])).toEqual(DEFAULT_FOLLOWUP_SETTINGS);
  });

  it('never lets the number of follow-ups pass the hard limit of 3; zero is allowed', () => {
    expect(followupSettings([{ key: 'max_followups', value: '9' }]).max_followups).toBe(3);
    expect(followupSettings([{ key: 'max_followups', value: '0' }]).max_followups).toBe(0);
  });
});

describe('flowInputFor', () => {
  it('passes the lead, with dates in the one form the rules compare', () => {
    const input = flowInputFor(row({ replied_at: '2026-12-01T10:00:00.123456+02:00' }), SETTINGS, NOW);
    expect(input.lead).toEqual({
      id: 1, status: 'open', stage: 'approach', created_at: '2026-11-01T08:00:00.000Z', decided_at: '2026-11-02T08:00:00.000Z',
      replied_at: '2026-12-01T08:00:00.123Z', stage_changed_at: '2026-11-02T08:00:00.000Z', closed_at: null, close_reason: null, close_note: null, approach_step: null,
    });
    expect(input.settings).toBe(SETTINGS);
    expect(input.now).toBe(NOW);
  });

  it('keeps null dates null and treats an unknown status or stage as the first one / none', () => {
    expect(flowInputFor(row({ status: 'draft', stage: 'contract', decided_at: null, stage_changed_at: null }), SETTINGS, NOW).lead)
      .toMatchObject({ status: 'needs_review', stage: null, decided_at: null, replied_at: null, stage_changed_at: null });
  });

  it('passes the closing of a closed lead', () => {
    expect(flowInputFor(row(closed()), SETTINGS, NOW).lead).toMatchObject({
      status: 'lost', closed_at: '2026-12-05T08:00:00.000Z', close_reason: 'no_answer', close_note: 'three tries',
    });
  });

  it('treats a close reason outside the list as none', () => {
    expect(flowInputFor(row(closed({ close_reason: 'bankrupt' })), SETTINGS, NOW).lead.close_reason).toBeNull();
  });

  it('passes the drafts of the conversation kinds and drops any other', () => {
    const input = flowInputFor(row({
      drafts: [
        draft({ id: 30, status: 'sent', sent_at: '2026-11-04T08:00:00+00:00' }),
        draft({ id: 31, kind: 'approach_followup', status: 'approved', contact_id: null }),
        draft({ id: 32, kind: 'newsletter' }),
        draft({ id: 33, status: 'archived' }),
      ],
    }), SETTINGS, NOW);
    expect(input.drafts).toEqual([
      { id: 30, kind: 'first_approach', status: 'sent', contact_id: 5, created_at: '2026-11-03T08:00:00.000Z', sent_at: '2026-11-04T08:00:00.000Z' },
      { id: 31, kind: 'approach_followup', status: 'approved', contact_id: null, created_at: '2026-11-03T08:00:00.000Z', sent_at: null },
    ]);
  });

  it("passes every meeting of the company, whatever the lead", () => {
    const input = flowInputFor(row({}, { meetings: [meeting(), meeting({ id: 41, status: 'cancelled', lead_id: null })] }), SETTINGS, NOW);
    expect(input.meetings).toEqual([
      { id: 40, status: 'scheduled', scheduled_at: '2026-12-20T09:00:00.000Z', created_at: '2026-11-10T08:00:00.000Z', lead_id: 1 },
      { id: 41, status: 'cancelled', scheduled_at: '2026-12-20T09:00:00.000Z', created_at: '2026-11-10T08:00:00.000Z', lead_id: null },
    ]);
  });

  it('passes the routes of the confirmed contacts, those of the suggested ones apart, and the general routes of the company', () => {
    const input = flowInputFor(row({}, {
      general_email: 'info@example.com', general_phone: '03-1234567',
      contacts: [
        contact({ opted_out_at: '2026-11-20T00:00:00+00:00', phone: '050' }),
        contact({ id: 6, status: 'suggested', email: 'ceo@example.com' }),
        contact({ id: 7, status: 'dismissed', email: 'old@example.com' }),
      ],
    }), SETTINGS, NOW);
    expect(input.contacts).toEqual([{ opted_out_at: '2026-11-20T00:00:00+00:00', email: 'dana@example.com', linkedin_url: null, phone: '050' }]);
    expect(input.openSuggestions).toEqual([{ email: 'ceo@example.com', linkedin_url: null }]);
    expect(input.company).toEqual({ general_email: 'info@example.com', general_phone: '03-1234567' });
  });
});

describe('isHiddenAsExcluded (R-EXC-05)', () => {
  const excluded = { excluded: [{ id: 3 }] };

  it('hides a lead of an excluded company', () => {
    expect(isHiddenAsExcluded(row({}, excluded))).toBe(true);
    expect(isHiddenAsExcluded(row({ status: 'needs_review' }, excluded))).toBe(true);
  });

  it('still shows it once it is closed, and never hides other companies', () => {
    expect(isHiddenAsExcluded(row({ status: 'lost' }, excluded))).toBe(false);
    expect(isHiddenAsExcluded(row({ status: 'won' }, excluded))).toBe(false);
    expect(isHiddenAsExcluded(row())).toBe(false);
  });
});

describe('boardCardFor', () => {
  it('gives the lead with its company, owner, deal fields and flow', () => {
    const card = boardCardFor(row(), SETTINGS, NOW);
    expect(card).toEqual({
      id: 1, company_id: 7, board_status: 'not_started', company_name: 'Arava', company_kind: 'company', status: 'open', stage: 'approach', business_need: 'A distributor in Japan', deal_model: 'retainer',
      expected_value_usd: 20000, owner_id: 'u1', owner_name: 'Shir', target_country: 'Japan',
      need_type: 'market_entry_distribution', created_at: '2026-11-01T08:00:00+00:00', replied_at: null, meeting_kind: null,
      flow: { step: 'approved', since: '2026-11-02T08:00:00.000Z', next: { kind: 'find_route' }, skipped: ['message', 'waiting', 'replied', 'meeting'] },
      contact: null, last_action: null, next_task: null, next_date: null,
    });
  });

  it('is null for a lead that left the flow (R-FLOW-01) and for a hidden excluded company', () => {
    expect(boardCardFor(row({ status: 'rejected' }), SETTINGS, NOW)).toBeNull();
    expect(boardCardFor(row({ status: 'deferred' }), SETTINGS, NOW)).toBeNull();
    expect(boardCardFor(row({}, { excluded: [{ id: 3 }] }), SETTINGS, NOW)).toBeNull();
  });

  it('a lead in review has no owner name when nobody owns it', () => {
    const card = boardCardFor(row({ status: 'manual_assignment', owner_id: null, owner: null, decided_at: null }), SETTINGS, NOW);
    expect(card).toMatchObject({ status: 'manual_assignment', owner_name: null, flow: { step: 'review', next: { kind: 'assign' } } });
  });

  it('the main contact is confirmed and not opted out, role-checked first, then the oldest (R-FLOW-15)', () => {
    const contacts = [
      contact({ id: 9, full_name: 'Opted out', verified: true, opted_out_at: '2026-11-20T00:00:00+00:00' }),
      contact({ id: 3, full_name: 'Suggested', verified: true, status: 'suggested' }),
      contact({ id: 8, full_name: 'Newer' }),
      contact({ id: 6, full_name: 'Older' }),
      contact({ id: 7, full_name: 'Checked', verified: true }),
    ];
    expect(boardCardFor(row({}, { contacts }), SETTINGS, NOW)?.contact).toEqual({
      id: 7, full_name: 'Checked', job_title: 'VP Sales', email: 'dana@example.com', phone: null, linkedin_url: null,
    });
    expect(boardCardFor(row({}, { contacts: contacts.slice(0, 4) }), SETTINGS, NOW)?.contact?.full_name).toBe('Older');
    expect(boardCardFor(row({}, { contacts: contacts.slice(0, 2) }), SETTINGS, NOW)?.contact).toBeNull();
  });

  it("the next task is the company's earliest open one, tasks without a date last, and it sets the next date (R-FLOW-16)", () => {
    const tasks = [
      { id: 1, description: 'No date', due_date: null, done: false },
      { id: 2, description: 'Later', due_date: '2026-12-20', done: false },
      { id: 3, description: 'Done long ago', due_date: '2026-01-01', done: true },
      { id: 5, description: 'Sooner, added later', due_date: '2026-12-11', done: false },
      { id: 4, description: 'Sooner', due_date: '2026-12-11', done: false },
    ];
    const card = boardCardFor(row({}, { tasks }), SETTINGS, NOW);
    expect(card?.next_task).toEqual({ id: 4, description: 'Sooner', due_date: '2026-12-11' });
    expect(card?.next_date).toBe('2026-12-11');
    const undated = boardCardFor(row({}, { tasks: tasks.slice(0, 1) }), SETTINGS, NOW);
    expect(undated?.next_task).toEqual({ id: 1, description: 'No date', due_date: null });
    expect(undated?.next_date).toBeNull();
  });

  it('without a dated task the next date is the follow-up due date', () => {
    const sent = draft({ status: 'sent', sent_at: '2026-12-07T12:00:00+00:00' });
    const card = boardCardFor(row({ drafts: [sent] }, { contacts: [contact()] }), SETTINGS, NOW);
    expect(card?.flow).toMatchObject({ step: 'waiting', next: { kind: 'wait', contact_id: 5, due_at: '2026-12-12T12:00:00.000Z' } });
    expect(card?.next_date).toBe('2026-12-12T12:00:00.000Z');
  });

  it('a follow-up is due once the settings\' days passed, and none is offered past the limit', () => {
    const first = draft({ id: 30, status: 'sent', sent_at: '2026-12-01T12:00:00+00:00' });
    expect(boardCardFor(row({ drafts: [first] }), SETTINGS, NOW)?.flow.next).toEqual({ kind: 'followup', contact_id: 5, number: 1, due_at: expect.any(String) as string });
    const second = draft({ id: 31, kind: 'approach_followup', status: 'sent', sent_at: '2026-12-02T12:00:00+00:00' });
    const limited = boardCardFor(row({ drafts: [first, second] }), { max_followups: 1, followup_after_days: 5 }, NOW);
    expect(limited?.flow.next).toEqual({ kind: 'wait', contact_id: 5, due_at: null });
    expect(limited?.next_date).toBeNull();
  });

  it('or the time of the upcoming meeting', () => {
    const card = boardCardFor(row({}, { meetings: [meeting()] }), SETTINGS, NOW);
    expect(card?.flow).toMatchObject({ step: 'meeting', next: { kind: 'meeting_upcoming', meeting_id: 40, at: '2026-12-20T09:00:00.000Z' } });
    expect(card?.meeting_kind).toBeNull();
    expect(boardCardFor(row({ stage: 'meeting' }, { meetings: [meeting({ kind: 'phone' })] }), SETTINGS, NOW)?.meeting_kind).toBe('phone');
    expect(card?.next_date).toBe('2026-12-20T09:00:00.000Z');
  });

  it('a meeting whose time passed waits for its summary; the comparison is by time, not by text', () => {
    // 13:30+02:00 is 11:30 UTC, before NOW (12:00 UTC), although "13:30" sorts after "12:00".
    const card = boardCardFor(row({}, { meetings: [meeting({ scheduled_at: '2026-12-09T13:30:00+02:00' })] }), SETTINGS, NOW);
    expect(card?.flow.next).toEqual({ kind: 'summarize', meeting_id: 40 });
    expect(card?.last_action).toEqual({ type: 'meeting', channel: null, at: '2026-12-09T11:30:00.000Z' });
  });

  it('the last action is the latest of the last sent message, the reply and the last meeting that took place (R-FLOW-17)', () => {
    const drafts = [
      draft({ id: 30, status: 'sent', sent_at: '2026-11-04T08:00:00+00:00' }),
      draft({ id: 31, kind: 'approach_followup', channel: 'linkedin', status: 'sent', sent_at: '2026-11-12T08:00:00+00:00' }),
      draft({ id: 32, kind: 'approach_followup', status: 'pending' }),
    ];
    expect(boardCardFor(row({ drafts }), SETTINGS, NOW)?.last_action).toEqual({ type: 'sent', channel: 'linkedin', at: '2026-11-12T08:00:00.000Z' });
    expect(boardCardFor(row({ drafts, replied_at: '2026-11-15T08:00:00+00:00' }), SETTINGS, NOW)?.last_action)
      .toEqual({ type: 'reply', channel: null, at: '2026-11-15T08:00:00.000Z' });
    const meetings = [
      meeting({ id: 40, status: 'done', scheduled_at: '2026-11-20T09:00:00+00:00' }),
      meeting({ id: 41, status: 'cancelled', scheduled_at: '2026-11-25T09:00:00+00:00' }),
      meeting({ id: 42, scheduled_at: '2026-12-20T09:00:00+00:00' }),
    ];
    expect(boardCardFor(row({ drafts, replied_at: '2026-11-15T08:00:00+00:00' }, { meetings }), SETTINGS, NOW)?.last_action)
      .toEqual({ type: 'meeting', channel: null, at: '2026-11-20T09:00:00.000Z' });
  });

  it('a lead at the quote stage is at the quote step, whose next action is closing', () => {
    expect(boardCardFor(row({ stage: 'quote', stage_changed_at: '2026-11-20T08:00:00+00:00' }), SETTINGS, NOW)).toMatchObject({
      stage: 'quote',
      flow: { step: 'quote', since: '2026-11-20T08:00:00.000Z', next: { kind: 'close', lead_id: 1 } },
    });
  });

  it('a closed lead is the closed step with its outcome, also for an excluded company', () => {
    const card = boardCardFor(row(closed({ close_reason: 'not_relevant', close_note: null }), { excluded: [{ id: 3 }] }), SETTINGS, NOW);
    expect(card?.flow).toMatchObject({
      step: 'closed', reached: 'approved', since: '2026-12-05T08:00:00.000Z',
      next: { kind: 'done', outcome: 'lost', reason: 'not_relevant', note: null, lead_id: 1 },
    });
  });
});

describe('assembleBoard', () => {
  it('keeps the order of the rows and leaves out the leads that are not on the board', () => {
    const rows = [row({ id: 4, status: 'needs_review' }), row({ id: 3, status: 'rejected' }), row({ id: 2 }, { excluded: [{ id: 1 }] }), row({ id: 1 })];
    expect(assembleBoard(rows, SETTINGS, NOW).map((card) => [card.id, card.flow.step])).toEqual([[4, 'review'], [1, 'approved']]);
  });
});

describe('needsYou (R-FLOW-13)', () => {
  it('is true for the actions that wait on the owner', () => {
    const kinds = (rows: FlowBoardRow[]) => assembleBoard(rows, SETTINGS, NOW).map((card) => [card.flow.next.kind, needsYou(card)]);
    expect(kinds([
      row({ status: 'needs_review' }),
      row({ drafts: [draft()] }),
      row({ drafts: [draft({ status: 'sent', sent_at: '2026-12-08T12:00:00+00:00' })] }),
      row({}, { meetings: [meeting()] }),
      row({ status: 'won', closed_at: '2026-12-01T00:00:00+00:00' }),
    ])).toEqual([['decide', true], ['send', true], ['wait', false], ['meeting_upcoming', false], ['done', false]]);
  });
});

describe('one status with the companies board', () => {
  const outbound = [{ occurred_at: '2026-12-01T12:00:00+00:00', channel: 'email' }, { occurred_at: '2026-12-07T12:00:00+00:00', channel: 'linkedin' }];

  it('a message recorded outside the CRM shows as the status, the step, the last action and the follow-up date', () => {
    expect(boardCardFor(row({ approach_step: 'linkedin_sent' }, { outbound }), SETTINGS, NOW)).toMatchObject({
      board_status: 'linkedin_sent', flow: { step: 'waiting', since: '2026-12-07T12:00:00.000Z', next: { kind: 'wait' } },
      last_action: { type: 'sent', channel: 'linkedin', at: '2026-12-07T12:00:00.000Z' }, next_date: '2026-12-12T12:00:00.000Z',
    });
  });

  it('a connection request is not shown as a message, and an e-mail before it still is (R-FLOW-28)', () => {
    const card = boardCardFor(row({ approach_step: 'invite_sent' }, { outbound }), SETTINGS, NOW);
    expect(card).toMatchObject({ board_status: 'invite_sent', last_action: { type: 'invite', channel: 'linkedin' }, flow: { next: { kind: 'wait' } } });
    expect(boardCardFor(row({ approach_step: 'invite_accepted' }, { outbound: outbound.slice(0, 1) }), SETTINGS, NOW)?.last_action).toMatchObject({ type: 'sent', channel: 'email' });
  });

  it('every other state has the status of the companies board too', () => {
    const status = (changes: Partial<FlowBoardRow>) => boardCardFor(row(changes), SETTINGS, NOW)?.board_status;
    expect(status({})).toBe('not_started');
    expect(status({ status: 'needs_review', stage: null })).toBe('in_review');
    expect(status({ stage: 'quote' })).toBe('proposal');
    expect(status(closed())).toBe('no_answer');
  });
});

describe('fetchLeadFlowBoard', () => {
  const settings = ok([{ key: 'max_followups', value: '2' }, { key: 'followup_after_days', value: '5' }]);

  it('reads my leads and the follow-up settings in two requests and assembles the board', async () => {
    const { leads: cards, settings: settingsQueries } = answerTables({ leads: ok([row({ drafts: [draft({ status: 'sent', sent_at: '2026-12-01T12:00:00+00:00' })] })]), settings });
    const board = await fetchLeadFlowBoard({ owner: 'me', userId: 'u1' }, NOW);
    expect(board).toHaveLength(1);
    expect(board[0]?.flow.next).toEqual({ kind: 'followup', contact_id: 5, number: 1, due_at: expect.any(String) as string });
    expect(cards).toHaveLength(1);
    const select = String(cards[0]?.argsOf('select')?.[0]);
    for (const part of [
      'owner:profiles!leads_owner_id_fkey(display_name)', 'company:companies(', 'contacts(', 'opted_out_at, status)', 'meetings(',
      'lead_id, kind)', 'tasks(id, description, due_date, done)', 'excluded:exclusions(id)', 'drafts(', 'approach_step', 'outbound:activities(occurred_at, channel)', 'stage_changed_at', 'expected_value_usd',
    ]) expect(select).toContain(part);
    expect(cards[0]?.calls.slice(1)).toEqual([
      ['eq', 'company.tasks.done', false],
      ['eq', 'company.outbound.direction', 'outbound'],
      ['in', 'company.contacts.status', ['confirmed', 'suggested']],
      ['eq', 'company.excluded.kind', 'company'],
      ['not', 'status', 'in', '(rejected,deferred)'],
      ['eq', 'owner_id', 'u1'],
      ['order', 'id', { ascending: false }],
      ['limit', 500],
    ]);
    expect(settingsQueries[0]?.calls).toEqual([['select', 'key, value'], ['in', 'key', ['max_followups', 'followup_after_days']]]);
  });

  it('reads one lead for its own page by the same rules, also when its company is excluded', async () => {
    const excluded = row();
    const { leads: cards } = answerTables({ leads: ok({ ...excluded, company: { ...excluded.company, excluded: [{ id: 1 }] } }), settings });
    const card = await runQuery(leadFlowCardQuery(excluded.id));
    expect(card?.flow.step).toBe('approved');
    expect(cards[0]?.calls.slice(-2)).toEqual([['eq', 'id', excluded.id], ['maybeSingle']]);
    answerTables({ leads: ok(null), settings });
    await expect(runQuery(leadFlowCardQuery(404))).resolves.toBeNull();
  });

  it("does not filter by owner for everyone's board", async () => {
    const { leads: cards } = answerTables({ leads: ok([]), settings: ok([]) });
    await expect(fetchLeadFlowBoard({ owner: 'all', userId: 'u1' }, NOW)).resolves.toEqual([]);
    expect(cards[0]?.calls.some((call) => call[1] === 'owner_id')).toBe(false);
  });

  it('throws when either request fails', async () => {
    answerTables({ leads: failed('permission denied for table leads'), settings });
    await expect(fetchLeadFlowBoard({ owner: 'me', userId: 'u1' })).rejects.toThrow('permission denied for table leads');
    answerTables({ leads: ok([]), settings: failed('permission denied for table settings') });
    await expect(fetchLeadFlowBoard({ owner: 'me', userId: 'u1' })).rejects.toThrow('permission denied for table settings');
  });
});

describe('leadFlowBoardQuery', () => {
  it('is keyed by the main table, the scope and, for my board, the person', async () => {
    expect(leadFlowBoardQuery({ owner: 'me', userId: 'u1' }).queryKey).toEqual(['leads', 'flow', { owner: 'me', userId: 'u1' }]);
    expect(leadFlowBoardQuery({ owner: 'all', userId: 'u1' }).queryKey).toEqual(['leads', 'flow', { owner: 'all', userId: null }]);
    answerTables({ leads: ok([row({ status: 'needs_review' })]), settings: ok([]) });
    const board = await runQuery(leadFlowBoardQuery({ owner: 'me', userId: 'u1' }));
    expect(board.map((card) => card.flow.step)).toEqual(['review']);
  });
});

describe('setNextStepDate (R-FLOW-16)', () => {
  const newTask = { description: 'Schedule a meeting', assigneeId: 'u1' };

  it("moves the company's earliest open task when there is one", async () => {
    const { tasks } = answerTables({ tasks: ok({ id: 9 }) });
    await setNextStepDate({ id: 1, company_id: 7, next_task: { id: 9, description: 'Call', due_date: '2026-12-10' } }, '2026-12-15', newTask);
    expect(tasks[0]?.calls.slice(0, 2)).toEqual([['update', { due_date: '2026-12-15' }], ['eq', 'id', 9]]);
  });

  it('makes a task for the date when the company has none', async () => {
    const { tasks } = answerTables({ tasks: ok({ id: 10 }) });
    await setNextStepDate({ id: 1, company_id: 7, next_task: null }, '2026-12-15', newTask);
    expect(tasks[0]?.argsOf('insert')?.[0]).toEqual({
      company_id: 7, lead_id: 1, description: 'Schedule a meeting', assignee_id: 'u1', due_date: '2026-12-15', is_client_commitment: false,
    });
  });

  it('has nothing to clear without a task', async () => {
    const { tasks } = answerTables({ tasks: ok(null) });
    await setNextStepDate({ id: 1, company_id: 7, next_task: null }, null, newTask);
    expect(tasks).toHaveLength(0);
  });
});
