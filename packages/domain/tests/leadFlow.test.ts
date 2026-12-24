import { describe, expect, it } from 'vitest';
import { followupState, leadFlowFor } from '../src/leadFlow.ts';
import type { FlowDraft, FlowLead, FlowMeeting, LeadFlowInput } from '../src/leadFlow.ts';

const now = new Date('2026-12-10T12:00:00.000Z');
const settings = { max_followups: 2, followup_after_days: 5 };

const lead = (over: Partial<FlowLead> = {}): FlowLead => ({
  id: 5, status: 'open', stage: 'approach', created_at: '2026-12-01T08:00:00.000Z', decided_at: '2026-12-02T08:00:00.000Z',
  stage_changed_at: '2026-12-03T08:00:00.000Z', closed_at: null, close_reason: null, close_note: null, ...over,
});
const input = (over: Partial<LeadFlowInput> = {}): LeadFlowInput => ({
  lead: lead(), drafts: [], meetings: [], contacts: [], openSuggestions: [],
  company: { general_email: null, general_phone: null }, settings, now, ...over,
});
const draft = (over: Partial<FlowDraft> = {}): FlowDraft => ({
  id: 1, kind: 'first_approach', status: 'pending', contact_id: 9, created_at: '2026-12-03T09:00:00.000Z', sent_at: null, ...over,
});
const meeting = (over: Partial<FlowMeeting> = {}): FlowMeeting => ({
  id: 3, status: 'scheduled', scheduled_at: '2026-12-20T10:00:00.000Z', created_at: '2026-12-05T10:00:00.000Z', lead_id: 5, ...over,
});
const reachable = { email: 'a@b.example', linkedin_url: null, phone: null, opted_out_at: null };

describe('review', () => {
  it('rejected and deferred leads are out of the flow', () => {
    expect(leadFlowFor(input({ lead: lead({ status: 'rejected', stage: null }) }))).toBeNull();
    expect(leadFlowFor(input({ lead: lead({ status: 'deferred', stage: null }) }))).toBeNull();
  });
  it('leads waiting for a decision are in review; unassigned ones need an owner first', () => {
    expect(leadFlowFor(input({ lead: lead({ status: 'needs_review', stage: null }) }))).toMatchObject({ step: 'review', since: '2026-12-01T08:00:00.000Z', next: { kind: 'decide' } });
    expect(leadFlowFor(input({ lead: lead({ status: 'verify', stage: null }) }))).toMatchObject({ step: 'review', next: { kind: 'decide' } });
    expect(leadFlowFor(input({ lead: lead({ status: 'manual_assignment', stage: null }) }))).toMatchObject({ step: 'review', next: { kind: 'assign' } });
  });
});

describe('approved, before the first message', () => {
  it('nobody to reach: find a route', () => {
    expect(leadFlowFor(input())).toMatchObject({ step: 'approved', since: '2026-12-02T08:00:00.000Z', next: { kind: 'find_route' } });
  });
  it('a suggested person or a general route: pick a contact', () => {
    expect(leadFlowFor(input({ openSuggestions: [{ email: null, linkedin_url: 'https://linkedin.example/in/x' }] }))?.next.kind).toBe('pick_contact');
    expect(leadFlowFor(input({ company: { general_email: 'info@acme.example', general_phone: null } }))?.next.kind).toBe('pick_contact');
    expect(leadFlowFor(input({ openSuggestions: [{ email: null, linkedin_url: null }] }))?.next.kind).toBe('find_route');
  });
  it('a reachable saved contact: write the message; an opted-out one does not count', () => {
    expect(leadFlowFor(input({ contacts: [reachable] }))?.next.kind).toBe('draft_message');
    expect(leadFlowFor(input({ contacts: [{ ...reachable, opted_out_at: '2026-12-01T00:00:00.000Z' }] }))?.next.kind).toBe('find_route');
  });
  it('falls back to the creation time for a lead without a decision time (one made by hand)', () => {
    expect(leadFlowFor(input({ lead: lead({ decided_at: null }) }))?.since).toBe('2026-12-01T08:00:00.000Z');
  });
});

describe('message and waiting', () => {
  it('a draft waiting for approval or sending is the next thing to send', () => {
    expect(leadFlowFor(input({ drafts: [draft()] }))).toMatchObject({ step: 'message', next: { kind: 'send', draft_id: 1, approved: false } });
    expect(leadFlowFor(input({ drafts: [draft({ status: 'approved' })] }))?.next).toMatchObject({ kind: 'send', approved: true });
  });
  const sent = draft({ status: 'sent', sent_at: '2026-12-04T09:00:00.000Z' });
  it('after sending: wait until the follow-up is due, then follow up', () => {
    expect(leadFlowFor(input({ drafts: [sent], now: new Date('2026-12-06T00:00:00.000Z') }))).toMatchObject({
      step: 'waiting', since: '2026-12-04T09:00:00.000Z', next: { kind: 'wait', contact_id: 9, due_at: '2026-12-09T09:00:00.000Z' },
    });
    expect(leadFlowFor(input({ drafts: [sent] }))?.next).toMatchObject({ kind: 'followup', contact_id: 9, number: 1 });
  });
  it('a follow-up already written is sent before anything else', () => {
    const followup = draft({ id: 2, kind: 'approach_followup', created_at: '2026-12-09T10:00:00.000Z' });
    expect(leadFlowFor(input({ drafts: [sent, followup] }))).toMatchObject({ step: 'waiting', next: { kind: 'send', draft_id: 2 } });
  });
  it('at the follow-up limit: wait with no due date', () => {
    const followups = [1, 2].map((n) => draft({ id: 10 + n, kind: 'approach_followup', status: 'sent', sent_at: `2026-12-0${5 + n}T09:00:00.000Z` }));
    expect(leadFlowFor(input({ drafts: [sent, ...followups], now: new Date('2026-12-30T00:00:00.000Z') }))?.next).toMatchObject({ kind: 'wait', due_at: null });
  });
  it('a rejected draft does not count as written', () => {
    expect(leadFlowFor(input({ drafts: [draft({ status: 'rejected' })] }))?.step).toBe('approved');
  });
});

describe('the approach step set on the companies board (R-FLOW-27)', () => {
  const sent = draft({ status: 'sent', sent_at: '2026-12-04T09:00:00.000Z' });
  const at = (approach_step: string | null, over: Partial<LeadFlowInput> = {}) => leadFlowFor(input({ lead: lead({ approach_step }), ...over }));
  it('a message sent outside the CRM counts: the lead waits, then a follow-up is due', () => {
    for (const step of ['linkedin_sent', 'email_sent', 'reminder_sent']) {
      expect(at(step, { last_outbound_at: '2026-12-08T09:00:00.000Z' })).toMatchObject({
        step: 'waiting', since: '2026-12-08T09:00:00.000Z', next: { kind: 'wait', contact_id: null, due_at: '2026-12-13T09:00:00.000Z' }, skipped: ['replied', 'meeting'],
      });
    }
    expect(at('email_sent', { last_outbound_at: '2026-12-01T09:00:00.000Z' })?.next).toMatchObject({ kind: 'followup', number: 1 });
    expect(at('reminder_sent', { last_outbound_at: '2026-12-01T09:00:00.000Z' })?.next).toMatchObject({ kind: 'followup', number: 2 });
  });
  it('a reminder at the follow-up limit: wait with no due date', () => {
    expect(at('reminder_sent', { last_outbound_at: '2026-12-01T09:00:00.000Z', settings: { max_followups: 1, followup_after_days: 5 } })?.next)
      .toMatchObject({ kind: 'wait', due_at: null });
  });
  it('when nobody knows the day it was sent: it waits, with no invented date', () => {
    expect(at('linkedin_sent')).toMatchObject({ step: 'waiting', since: '2026-12-03T08:00:00.000Z', next: { kind: 'wait', due_at: null } });
  });
  it('a draft already written goes out first', () => {
    expect(at('linkedin_sent', { drafts: [draft()] })).toMatchObject({ step: 'waiting', next: { kind: 'send', draft_id: 1 } });
  });
  it('the later of the last sent draft and the last outbound message counts', () => {
    expect(at('reminder_sent', { drafts: [sent], last_outbound_at: '2026-12-09T09:00:00.000Z' })).toMatchObject({
      since: '2026-12-09T09:00:00.000Z', next: { kind: 'wait', contact_id: 9, due_at: '2026-12-14T09:00:00.000Z' },
    });
    expect(at('email_sent', { drafts: [sent], last_outbound_at: '2026-12-02T09:00:00.000Z' })?.since).toBe('2026-12-04T09:00:00.000Z');
  });
  it('"not started" picked by a person is not started, whatever was sent before', () => {
    expect(at('not_started', { drafts: [sent], contacts: [reachable] })).toMatchObject({ step: 'approved', next: { kind: 'draft_message' } });
  });
  it('an outbound message alone does not move a lead whose step is empty', () => {
    expect(at(null, { last_outbound_at: '2026-12-08T09:00:00.000Z' })?.step).toBe('approved');
  });
});

describe('a LinkedIn connection request (R-FLOW-28)', () => {
  const sent = draft({ status: 'sent', sent_at: '2026-12-04T09:00:00.000Z' });
  const at = (approach_step: string, over: Partial<LeadFlowInput> = {}) => leadFlowFor(input({ lead: lead({ approach_step }), ...over }));
  it('waits the usual days, then asks to check whether it was accepted, and never asks for a follow-up', () => {
    expect(at('invite_sent', { last_outbound_at: '2026-12-08T09:00:00.000Z' })).toMatchObject({
      step: 'waiting', since: '2026-12-08T09:00:00.000Z', next: { kind: 'wait', due_at: '2026-12-13T09:00:00.000Z' },
    });
    expect(at('invite_sent', { last_outbound_at: '2026-12-05T12:00:00.000Z' })?.next).toEqual({ kind: 'check_invite', due_at: '2026-12-10T12:00:00.000Z' });
  });
  it('when nobody knows the day it was sent: check it now, with no invented date', () => {
    expect(at('invite_sent')).toMatchObject({ step: 'waiting', since: '2026-12-03T08:00:00.000Z', next: { kind: 'check_invite', due_at: null } });
  });
  it('a draft already written goes out without waiting for the connection', () => {
    expect(at('invite_sent', { drafts: [draft()] })).toMatchObject({ step: 'waiting', next: { kind: 'send', draft_id: 1 } });
  });
  it('once accepted, the first message is next, whatever was sent before', () => {
    expect(at('invite_accepted', { drafts: [sent], contacts: [reachable], last_outbound_at: '2026-12-01T09:00:00.000Z' }))
      .toMatchObject({ step: 'approved', next: { kind: 'draft_message' } });
    expect(at('invite_accepted', { drafts: [draft()] })).toMatchObject({ step: 'message', next: { kind: 'send' } });
  });
});

describe('replied', () => {
  const sent = draft({ status: 'sent', sent_at: '2026-12-04T09:00:00.000Z' });
  const replied = lead({ replied_at: '2026-12-06T10:00:00.000Z' });
  it('a recorded reply moves the lead on: book a meeting, or first send what is already written', () => {
    expect(leadFlowFor(input({ lead: replied, drafts: [sent] }))).toMatchObject({
      step: 'replied', since: '2026-12-06T10:00:00.000Z', next: { kind: 'schedule', contact_id: 9 }, skipped: ['meeting'],
    });
    expect(leadFlowFor(input({ lead: replied, drafts: [sent, draft({ id: 2, kind: 'approach_followup' })] }))?.next).toMatchObject({ kind: 'send', draft_id: 2 });
    expect(leadFlowFor(input({ lead: replied }))?.next).toMatchObject({ kind: 'schedule', contact_id: null });
  });
  it('a reply stops follow-ups', () => {
    expect(followupState([sent], settings, now, true)).toMatchObject({ due: false, blocker: 'replied' });
  });
});

describe('meeting and quote', () => {
  it('an upcoming meeting, a past one to summarise, a done one to close', () => {
    expect(leadFlowFor(input({ meetings: [meeting()] }))).toMatchObject({ step: 'meeting', next: { kind: 'meeting_upcoming', meeting_id: 3 } });
    expect(leadFlowFor(input({ meetings: [meeting({ scheduled_at: '2026-12-08T10:00:00.000Z' })] }))?.next.kind).toBe('summarize');
    expect(leadFlowFor(input({ meetings: [meeting({ status: 'done', scheduled_at: '2026-12-08T10:00:00.000Z' })] }))?.next).toMatchObject({ kind: 'close', lead_id: 5 });
  });
  it('ignores cancelled meetings and meetings of other leads from before this one was accepted', () => {
    expect(leadFlowFor(input({ meetings: [meeting({ status: 'cancelled' })] }))?.step).toBe('approved');
    expect(leadFlowFor(input({ meetings: [meeting({ lead_id: null, created_at: '2026-11-01T00:00:00.000Z' })] }))?.step).toBe('approved');
    expect(leadFlowFor(input({ meetings: [meeting({ lead_id: null })] }))?.step).toBe('meeting');
    expect(leadFlowFor(input({ lead: lead({ decided_at: null }), meetings: [meeting({ lead_id: 8 })] }))?.step).toBe('approved');
  });
  it('a lead set back to approach after a meeting was held follows the approach again', () => {
    const held = meeting({ status: 'done', lead_id: null, scheduled_at: '2026-12-02T10:00:00.000Z' });
    const back = lead({ stage: 'approach', approach_step: 'email_sent', stage_changed_at: '2026-12-08T08:00:00.000Z' });
    expect(leadFlowFor(input({ lead: back, meetings: [held] }))?.step).toBe('waiting');
    expect(leadFlowFor(input({ lead: back, meetings: [{ ...held, scheduled_at: '2026-12-08T12:00:00.000Z' }] }))?.step).toBe('meeting');
    expect(leadFlowFor(input({ lead: back, meetings: [{ ...held, status: 'scheduled' }] }))?.next.kind).toBe('summarize');
  });
  it('the stage set by hand moves the lead: meeting waits for a booking, quote waits for the close', () => {
    expect(leadFlowFor(input({ lead: lead({ stage: 'meeting' }) }))).toMatchObject({
      step: 'meeting', since: '2026-12-03T08:00:00.000Z', next: { kind: 'schedule', lead_id: 5 },
    });
    expect(leadFlowFor(input({ lead: lead({ stage: 'quote' }), meetings: [meeting()] }))).toMatchObject({ step: 'quote', next: { kind: 'close', lead_id: 5 } });
    expect(leadFlowFor(input({ lead: lead({ stage: 'quote', stage_changed_at: null }) }))?.since).toBe('2026-12-02T08:00:00.000Z');
    expect(leadFlowFor(input({ lead: lead({ stage: 'quote', stage_changed_at: null, decided_at: null }) }))?.since).toBe('2026-12-01T08:00:00.000Z');
  });
});

describe('closed', () => {
  it('reports the outcome, the step really reached and the steps that never happened', () => {
    const closed = lead({ status: 'lost', closed_at: '2026-12-09T00:00:00.000Z', close_reason: 'no_answer', close_note: 'n' });
    const flow = leadFlowFor(input({ lead: closed, drafts: [draft({ status: 'sent', sent_at: '2026-12-04T09:00:00.000Z' })] }));
    expect(flow).toMatchObject({
      step: 'closed', reached: 'waiting', since: '2026-12-09T00:00:00.000Z', skipped: ['replied', 'meeting'],
      next: { kind: 'done', outcome: 'lost', reason: 'no_answer', note: 'n', lead_id: 5 },
    });
  });
  it('a lead closed with no work done shows every step as skipped', () => {
    const flow = leadFlowFor(input({ lead: lead({ status: 'won' }) }));
    expect(flow).toMatchObject({ step: 'closed', reached: 'approved', since: '2026-12-01T08:00:00.000Z', skipped: ['message', 'waiting', 'replied', 'meeting'] });
  });
  it('a lead closed at the quote stage reached the quote', () => {
    expect(leadFlowFor(input({ lead: lead({ status: 'won', stage: 'quote', closed_at: '2026-12-09T00:00:00.000Z' }) }))).toMatchObject({ step: 'closed', reached: 'quote' });
  });
});

describe('follow-up state', () => {
  it('is null before anything was sent', () => {
    expect(followupState([draft()], settings, now)).toBeNull();
  });
  it('is blocked while a draft is waiting, and uses the current time by default', () => {
    const state = followupState([draft({ status: 'sent', sent_at: '2020-01-01T00:00:00.000Z' }), draft({ id: 2, kind: 'approach_followup' })], settings);
    expect(state).toMatchObject({ due: false, blocker: 'in_queue', number: 1, max: 2 });
    expect(followupState([draft({ status: 'sent', sent_at: '2020-01-01T00:00:00.000Z' })], settings)?.due).toBe(true);
  });
});
