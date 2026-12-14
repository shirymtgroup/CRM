// The rules of a review decision, checked before the database is asked, so the form can say what is missing. They
// mirror `decide_lead` (supabase/migrations/20261209000009_rule_corrections.sql, rules R-REV-01 to R-REV-07); the
// database stays the real check.

import { REJECT_REASONS } from '@ymt/domain';
import type { LeadDecision, RejectReason } from './api.ts';

/** Statuses a lead can be decided in (rule R-REV-01). */
export const DECIDABLE_STATUSES = ['needs_review', 'manual_assignment', 'verify', 'deferred'] as const;
export const DECISION_NOTE_MAX = 1000;
/** A deferred lead comes back after this many days unless a date is chosen (rule R-REV-07). */
export const DEFER_DEFAULT_DAYS = 90;
const DAY_MS = 86_400_000;

export type DecisionKind = LeadDecision['decision'];
/** The decisions that ask for more than a click. */
export type AskedDecision = Exclude<DecisionKind, 'accept'>;

/** What the decision form holds while it is filled in. */
export interface DecisionDraft {
  decision: DecisionKind;
  reason: RejectReason | '';
  note: string;
  /** YYYY-MM-DD; used when deferring. */
  deferUntil: string;
}

export type DecisionProblem = 'noOwner' | 'reasonRequired' | 'noteRequired' | 'noteTooLong' | 'dateRequired' | 'dateNotAfterToday';

export const isDecidable = (status: string): boolean => DECIDABLE_STATUSES.some((value) => value === status);

/** A date `days` after `today` (both YYYY-MM-DD, UTC). */
export function addDays(today: string, days: number): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Today in UTC as YYYY-MM-DD: the day the database compares the come-back date with. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function emptyDraft(decision: DecisionKind, today: string): DecisionDraft {
  return { decision, reason: '', note: '', deferUntil: addDays(today, DEFER_DEFAULT_DAYS) };
}

export const isRejectReason = (value: string): value is RejectReason => REJECT_REASONS.some((reason) => reason === value);

/** Whether this decision needs a note: verify, defer, and reject for "other" (rule R-REV-06). */
export function needsNote(draft: Pick<DecisionDraft, 'decision' | 'reason'>): boolean {
  return draft.decision === 'verify' || draft.decision === 'defer' || (draft.decision === 'reject' && draft.reason === 'other');
}

/** The first rule the draft breaks, or the decision to send. `hasOwner`: the database refuses a lead without one (R-REV-02). */
export function checkDecision(draft: DecisionDraft, { today, hasOwner }: { today: string; hasOwner: boolean }):
  { problem: DecisionProblem } | { decision: LeadDecision } {
  if (!hasOwner) return { problem: 'noOwner' };
  const note = draft.note.trim();
  if (draft.decision === 'reject' && draft.reason === '') return { problem: 'reasonRequired' };
  if (note === '' && needsNote(draft)) return { problem: 'noteRequired' };
  if (note.length > DECISION_NOTE_MAX) return { problem: 'noteTooLong' };
  switch (draft.decision) {
    case 'accept':
      return { decision: note === '' ? { decision: 'accept' } : { decision: 'accept', note } };
    case 'verify':
      return { decision: { decision: 'verify', note } };
    case 'defer':
      if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.deferUntil)) return { problem: 'dateRequired' };
      if (draft.deferUntil <= today) return { problem: 'dateNotAfterToday' };
      return { decision: { decision: 'defer', note, deferUntil: draft.deferUntil } };
    case 'reject':
      if (draft.reason === '') return { problem: 'reasonRequired' };
      return { decision: note === '' ? { decision: 'reject', reason: draft.reason } : { decision: 'reject', reason: draft.reason, note } };
  }
}
