import { describe, expect, it } from 'vitest';
import { addDays, todayUtc } from '@/shared/lib/days.ts';
import { checkDecision, emptyDraft, isDecidable, needsNote, type DecisionDraft } from './decision.ts';

const TODAY = '2026-12-10';
const check = (draft: Partial<DecisionDraft> & Pick<DecisionDraft, 'decision'>, hasOwner = true) =>
  checkDecision({ ...emptyDraft(draft.decision, TODAY), ...draft }, { today: TODAY, hasOwner });

describe('the decision rules, as decide_lead checks them', () => {
  it('starts a defer 90 days ahead, in UTC', () => {
    expect(emptyDraft('defer', TODAY).deferUntil).toBe('2027-03-10');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(todayUtc(new Date('2026-12-10T23:30:00-05:00'))).toBe('2026-12-11');
  });

  it('knows which statuses can be decided', () => {
    expect(['needs_review', 'manual_assignment', 'verify', 'deferred'].every(isDecidable)).toBe(true);
    expect(['rejected', 'open', 'won', 'lost'].some(isDecidable)).toBe(false);
  });

  it('refuses every decision without an owner', () => {
    expect(check({ decision: 'accept' }, false)).toEqual({ problem: 'noOwner' });
  });

  it('accepts at once, with a note when one is given', () => {
    expect(check({ decision: 'accept' })).toEqual({ decision: { decision: 'accept' } });
    expect(check({ decision: 'accept', note: ' ok ' })).toEqual({ decision: { decision: 'accept', note: 'ok' } });
  });

  it('needs a note to verify, and keeps it under 1,000 characters', () => {
    expect(needsNote({ decision: 'verify', reason: '' })).toBe(true);
    expect(check({ decision: 'verify', note: '   ' })).toEqual({ problem: 'noteRequired' });
    expect(check({ decision: 'verify', note: 'x'.repeat(1001) })).toEqual({ problem: 'noteTooLong' });
    expect(check({ decision: 'verify', note: ' Check the office ' })).toEqual({ decision: { decision: 'verify', note: 'Check the office' } });
  });

  it('needs a note and a date after today to defer', () => {
    expect(check({ decision: 'defer' })).toEqual({ problem: 'noteRequired' });
    expect(check({ decision: 'defer', note: 'Later', deferUntil: '' })).toEqual({ problem: 'dateRequired' });
    expect(check({ decision: 'defer', note: 'Later', deferUntil: TODAY })).toEqual({ problem: 'dateNotAfterToday' });
    expect(check({ decision: 'defer', note: 'Later' })).toEqual({ decision: { decision: 'defer', note: 'Later', deferUntil: '2027-03-10' } });
  });

  it('needs a reason to reject, and a note only for "other"', () => {
    expect(check({ decision: 'reject' })).toEqual({ problem: 'reasonRequired' });
    expect(check({ decision: 'reject', reason: 'wrong_market' })).toEqual({ decision: { decision: 'reject', reason: 'wrong_market' } });
    expect(check({ decision: 'reject', reason: 'wrong_market', note: 'EU only' })).toEqual({ decision: { decision: 'reject', reason: 'wrong_market', note: 'EU only' } });
    expect(check({ decision: 'reject', reason: 'other' })).toEqual({ problem: 'noteRequired' });
  });
});
