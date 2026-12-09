import { describe, expect, it } from 'vitest';
import { followupState, leadFlowFor } from '../src/leadFlow.ts';
import type { FlowDeal, FlowDraft, FlowMeeting, LeadFlowInput } from '../src/leadFlow.ts';

const now = new Date('2026-12-10T12:00:00.000Z');
const settings = { max_followups: 2, followup_after_days: 5 };

const input = (over: Partial<LeadFlowInput> = {}): LeadFlowInput => ({
  card: { status: 'accepted', created_at: '2026-12-01T08:00:00.000Z', decided_at: '2026-12-02T08:00:00.000Z' },
  deal: null, drafts: [], meetings: [], contacts: [], openSuggestions: [],
  company: { general_email: null, general_phone: null }, settings, now, ...over,
});
const deal = (over: Partial<FlowDeal> = {}): FlowDeal => ({
  id: 5, stage: 'outreach', status: 'open', stage_changed_at: '2026-12-03T08:00:00.000Z', created_at: '2026-12-02T08:00:00.000Z',
  closed_at: null, close_reason: null, close_note: null, ...over,
});
const draft = (over: Partial<FlowDraft> = {}): FlowDraft => ({
  id: 1, kind: 'first_approach', status: 'pending', contact_id: 9, created_at: '2026-12-03T09:00:00.000Z', sent_at: null, ...over,
});
const meeting = (over: Partial<FlowMeeting> = {}): FlowMeeting => ({
  id: 3, status: 'scheduled', scheduled_at: '2026-12-20T10:00:00.000Z', created_at: '2026-12-05T10:00:00.000Z', deal_id: 5, ...over,
});
const reachable = { email: 'a@b.example', linkedin_url: null, phone: null, opted_out_at: null };

describe('review', () => {
  it('rejected and deferred cards are out of the flow', () => {
    expect(leadFlowFor(input({ card: { ...input().card, status: 'rejected' } }))).toBeNull();
    expect(leadFlowFor(input({ card: { ...input().card, status: 'deferred' } }))).toBeNull();
  });
  it('cards waiting for a decision are in review; unassigned ones need an owner first', () => {
    expect(leadFlowFor(input({ card: { ...input().card, status: 'needs_review' } }))).toMatchObject({ step: 'review', next: { kind: 'decide' } });
    expect(leadFlowFor(input({ card: { ...input().card, status: 'verify' } }))).toMatchObject({ step: 'review', next: { kind: 'decide' } });
    expect(leadFlowFor(input({ card: { ...input().card, status: 'manual_assignment' } }))).toMatchObject({ step: 'review', next: { kind: 'assign' } });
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
  it('falls back to the creation time for a card without a decision time', () => {
    expect(leadFlowFor(input({ card: { status: 'accepted', created_at: '2026-12-01T08:00:00.000Z', decided_at: null } }))?.since).toBe('2026-12-01T08:00:00.000Z');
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

describe('replied', () => {
  const sent = draft({ status: 'sent', sent_at: '2026-12-04T09:00:00.000Z' });
  const replied = { ...input().card, replied_at: '2026-12-06T10:00:00.000Z' };
  it('a recorded reply moves the card on: book a meeting, or first send what is already written', () => {
    expect(leadFlowFor(input({ card: replied, drafts: [sent] }))).toMatchObject({
      step: 'replied', since: '2026-12-06T10:00:00.000Z', next: { kind: 'schedule', contact_id: 9 }, skipped: ['meeting'],
    });
    expect(leadFlowFor(input({ card: replied, drafts: [sent, draft({ id: 2, kind: 'approach_followup' })] }))?.next).toMatchObject({ kind: 'send', draft_id: 2 });
    expect(leadFlowFor(input({ card: replied }))?.next).toMatchObject({ kind: 'schedule', contact_id: null });
  });
  it('a reply stops follow-ups', () => {
    expect(followupState([sent], settings, now, true)).toMatchObject({ due: false, blocker: 'replied' });
  });
});

describe('meeting and quote', () => {
  it('an upcoming meeting, a past one to summarise, a done one to close', () => {
    expect(leadFlowFor(input({ deal: deal(), meetings: [meeting()] }))).toMatchObject({ step: 'meeting', next: { kind: 'meeting_upcoming', meeting_id: 3 } });
    expect(leadFlowFor(input({ deal: deal(), meetings: [meeting({ scheduled_at: '2026-12-08T10:00:00.000Z' })] }))?.next.kind).toBe('summarize');
    expect(leadFlowFor(input({ deal: deal(), meetings: [meeting({ status: 'done', scheduled_at: '2026-12-08T10:00:00.000Z' })] }))?.next).toMatchObject({ kind: 'close', deal_id: 5 });
  });
  it('ignores cancelled meetings and meetings from before the card was accepted', () => {
    expect(leadFlowFor(input({ meetings: [meeting({ status: 'cancelled' })] }))?.step).toBe('approved');
    expect(leadFlowFor(input({ meetings: [meeting({ deal_id: null, created_at: '2026-11-01T00:00:00.000Z' })] }))?.step).toBe('approved');
    expect(leadFlowFor(input({ meetings: [meeting({ deal_id: null })] }))?.step).toBe('meeting');
  });
  it('a deal moved by hand to a talking or quote stage moves the card with it', () => {
    expect(leadFlowFor(input({ deal: deal({ stage: 'call' }) }))).toMatchObject({ step: 'meeting', next: { kind: 'schedule' } });
    expect(leadFlowFor(input({ deal: deal({ stage: 'proposal' }) }))).toMatchObject({ step: 'quote', next: { kind: 'close' } });
  });
});

describe('closed', () => {
  it('reports the outcome, the step really reached and the steps that never happened', () => {
    const closed = deal({ status: 'lost', closed_at: '2026-12-09T00:00:00.000Z', close_reason: 'no_answer', close_note: 'n' });
    const flow = leadFlowFor(input({ deal: closed, drafts: [draft({ status: 'sent', sent_at: '2026-12-04T09:00:00.000Z' })] }));
    expect(flow).toMatchObject({
      step: 'closed', reached: 'waiting', since: '2026-12-09T00:00:00.000Z', skipped: ['replied', 'meeting'],
      next: { kind: 'done', outcome: 'lost', reason: 'no_answer', note: 'n', deal_id: 5 },
    });
  });
  it('a deal closed with no work done shows every step as skipped', () => {
    const flow = leadFlowFor(input({ deal: deal({ status: 'won' }) }));
    expect(flow).toMatchObject({ step: 'closed', reached: 'approved', since: '2026-12-02T08:00:00.000Z', skipped: ['message', 'waiting', 'replied', 'meeting'] });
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
