import { describe, expect, it } from 'vitest';
import {
  APPROACH_STEPS, BOARD_STATUSES, CLOSED_TRACKER_STATUSES, OTHER_BOARD_STATUSES, REAPPROACH, TRACKER_STATUSES,
  boardStatus, currentLead, trackerFields,
} from '../src/tracker.ts';
import type { TrackerLead, TrackerStatus } from '../src/tracker.ts';

const lead = (over: Partial<TrackerLead> = {}): TrackerLead => ({
  status: 'open', stage: 'approach', close_reason: null, approach_step: null, ...over,
});

describe('the lists', () => {
  it('eleven statuses to pick, in the order of the work; three of them close the lead', () => {
    expect(TRACKER_STATUSES).toEqual(['not_started', 'invite_sent', 'invite_accepted', 'linkedin_sent', 'email_sent', 'reminder_sent', 'meeting', 'proposal',
      'not_interested', 'no_answer', 'not_relevant']);
    expect(CLOSED_TRACKER_STATUSES.every((s) => (TRACKER_STATUSES as readonly string[]).includes(s))).toBe(true);
    expect(APPROACH_STEPS.every((s) => (TRACKER_STATUSES as readonly string[]).includes(s))).toBe(true);
    expect(REAPPROACH).toEqual(['approach', 'check_first', 'do_not_approach']);
  });
  it('the board shows the nine and the statuses no tracker status describes, each once', () => {
    expect(BOARD_STATUSES).toEqual([...TRACKER_STATUSES, ...OTHER_BOARD_STATUSES]);
    expect(new Set(BOARD_STATUSES).size).toBe(BOARD_STATUSES.length);
  });
});

describe('boardStatus', () => {
  it('a company without a lead', () => {
    expect(boardStatus(null)).toBe('no_lead');
  });
  it('a lead waiting for a decision is in review', () => {
    for (const status of ['needs_review', 'manual_assignment', 'verify']) {
      expect(boardStatus(lead({ status, stage: null }))).toBe('in_review');
    }
  });
  it('deferred, rejected and won are shown as they are, whatever the stage', () => {
    for (const stage of [null, 'approach', 'meeting', 'quote']) {
      expect(boardStatus(lead({ status: 'deferred', stage }))).toBe('deferred');
      expect(boardStatus(lead({ status: 'rejected', stage }))).toBe('rejected');
      expect(boardStatus(lead({ status: 'won', stage, approach_step: 'email_sent' }))).toBe('won');
    }
  });
  it('a lost lead shows its close reason; another reason or none is "closed, other"', () => {
    for (const reason of CLOSED_TRACKER_STATUSES) expect(boardStatus(lead({ status: 'lost', stage: 'meeting', close_reason: reason }))).toBe(reason);
    expect(boardStatus(lead({ status: 'lost', close_reason: 'other' }))).toBe('closed_other');
    expect(boardStatus(lead({ status: 'lost', close_reason: null }))).toBe('closed_other');
    expect(boardStatus(lead({ status: 'lost', close_reason: 'unknown' }))).toBe('closed_other');
  });
  it('an open lead in a meeting or at the quote, whatever the approach step', () => {
    for (const approach_step of [null, ...APPROACH_STEPS]) {
      expect(boardStatus(lead({ stage: 'meeting', approach_step }))).toBe('meeting');
      expect(boardStatus(lead({ stage: 'quote', approach_step }))).toBe('proposal');
    }
  });
  it('an open lead in the approach shows its step; empty or unknown is "not started"', () => {
    for (const step of APPROACH_STEPS) expect(boardStatus(lead({ approach_step: step }))).toBe(step);
    expect(boardStatus(lead({ approach_step: null }))).toBe('not_started');
    expect(boardStatus(lead({ approach_step: 'carrier_pigeon' }))).toBe('not_started');
  });
  it('an open lead without a stage or with an unknown one, and an unknown status, read as the approach', () => {
    expect(boardStatus(lead({ stage: null, approach_step: 'email_sent' }))).toBe('email_sent');
    expect(boardStatus(lead({ stage: 'unknown' }))).toBe('not_started');
    expect(boardStatus(lead({ status: 'something_new', stage: 'quote' }))).toBe('proposal');
  });
});

describe('trackerFields', () => {
  it('the message statuses are the approach with that step', () => {
    for (const step of APPROACH_STEPS) {
      expect(trackerFields(step)).toEqual({ status: 'open', stage: 'approach', approach_step: step, close_reason: null });
    }
  });
  it('meeting and proposal move the stage and keep the approach step', () => {
    expect(trackerFields('meeting')).toEqual({ status: 'open', stage: 'meeting', approach_step: null, close_reason: null });
    expect(trackerFields('proposal')).toEqual({ status: 'open', stage: 'quote', approach_step: null, close_reason: null });
  });
  it('the closing statuses lose the lead with that reason and keep the stage and step', () => {
    for (const reason of CLOSED_TRACKER_STATUSES) {
      expect(trackerFields(reason)).toEqual({ status: 'lost', stage: null, approach_step: null, close_reason: reason });
    }
  });

  // What set_tracker_status does with the fields: null stage and step keep what the lead has, and a lead without a stage
  // gets the approach.
  const apply = (before: TrackerLead, status: TrackerStatus): TrackerLead => {
    const f = trackerFields(status);
    return { status: f.status, stage: f.stage ?? before.stage ?? 'approach', approach_step: f.approach_step ?? before.approach_step,
      close_reason: f.close_reason };
  };
  const starts: TrackerLead[] = [
    lead(), lead({ stage: 'meeting', approach_step: 'email_sent' }), lead({ stage: 'quote', approach_step: 'reminder_sent' }),
    lead({ status: 'needs_review', stage: null }), lead({ status: 'deferred', stage: null }), lead({ status: 'rejected', stage: null }),
    lead({ status: 'won', stage: 'quote' }), lead({ status: 'lost', stage: 'meeting', close_reason: 'other' }),
    lead({ status: 'lost', stage: 'approach', close_reason: 'no_answer', approach_step: 'linkedin_sent' }),
  ];
  it('every status read back from the lead it wrote is the status picked, from any lead', () => {
    for (const status of TRACKER_STATUSES) {
      for (const start of starts) expect(boardStatus(apply(start, status)), `${status} from ${JSON.stringify(start)}`).toBe(status);
    }
  });
});

describe('currentLead', () => {
  const row = (id: number, status: string, created_at: string) => ({ id, status, created_at });
  it('none for a company without leads', () => {
    expect(currentLead([])).toBeNull();
  });
  it('the newest open lead, even when a closed or rejected lead is newer', () => {
    const leads = [row(1, 'open', '2026-01-01T00:00:00.000Z'), row(2, 'lost', '2026-04-01T00:00:00.000Z'),
      row(3, 'open', '2026-02-01T00:00:00.000Z'), row(4, 'needs_review', '2026-05-01T00:00:00.000Z')];
    expect(currentLead(leads)?.id).toBe(3);
    expect(currentLead([...leads].reverse())?.id).toBe(3);
  });
  it('without an open lead, the newest lead of any status', () => {
    const leads = [row(1, 'lost', '2026-01-01T00:00:00.000Z'), row(2, 'rejected', '2026-03-01T00:00:00.000Z'),
      row(3, 'won', '2026-02-01T00:00:00.000Z')];
    expect(currentLead(leads)?.id).toBe(2);
    expect(currentLead([...leads].reverse())?.id).toBe(2);
  });
  it('a single lead is the current one; of two equally new leads the higher id, as the database gate picks', () => {
    expect(currentLead([row(7, 'deferred', '2026-01-01T00:00:00.000Z')])?.id).toBe(7);
    const tied = [row(1, 'open', '2026-01-01T00:00:00.000Z'), row(2, 'open', '2026-01-01T00:00:00.000Z')];
    expect(currentLead(tied)?.id).toBe(2);
    expect(currentLead([...tied].reverse())?.id).toBe(2);
    // Without ids the first is kept.
    expect(currentLead([{ status: 'lost', created_at: 'a' }, { status: 'lost', created_at: 'a', tag: 2 }])).toEqual({ status: 'lost', created_at: 'a' });
  });
});
