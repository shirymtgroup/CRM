// The companies board: one status per company, the way the team kept it in its tracker sheet. It is not another stored
// status. It is read from the company's current lead (status, stage, close reason, approach step) and written back
// through the database gate `set_tracker_status`, which does the opposite of `boardStatus` below.

import type { CloseReason, LeadStage } from './enums.ts';

/**
 * How far the first approach got, while the lead is open in stage `approach` (`leads.approach_step`). Empty means not
 * started. On LinkedIn a connection request comes first: only after it is accepted can a message go out (`linkedin_sent`).
 */
export const APPROACH_STEPS = ['not_started', 'invite_sent', 'invite_accepted', 'linkedin_sent', 'email_sent', 'reminder_sent'] as const;
export type ApproachStep = (typeof APPROACH_STEPS)[number];

/** The statuses a person picks on the board, in the order of the work. */
export const TRACKER_STATUSES = ['not_started', 'invite_sent', 'invite_accepted', 'linkedin_sent', 'email_sent', 'reminder_sent',
  'meeting', 'proposal', 'not_interested', 'no_answer', 'not_relevant'] as const;
export type TrackerStatus = (typeof TRACKER_STATUSES)[number];
/** Tracker statuses of a closed (lost) lead. */
export const CLOSED_TRACKER_STATUSES = ['not_interested', 'no_answer', 'not_relevant'] as const;

/** What the board shows for a company whose lead no tracker status describes. Shown, never picked. */
export const OTHER_BOARD_STATUSES = ['no_lead', 'in_review', 'deferred', 'rejected', 'won', 'closed_other'] as const;
export type BoardStatus = TrackerStatus | (typeof OTHER_BOARD_STATUSES)[number];
export const BOARD_STATUSES: readonly BoardStatus[] = [...TRACKER_STATUSES, ...OTHER_BOARD_STATUSES];

/** Whether to approach a company again after its lead was closed (`companies.reapproach`). */
export const REAPPROACH = ['approach', 'check_first', 'do_not_approach'] as const;
export type Reapproach = (typeof REAPPROACH)[number];

export interface TrackerLead {
  status: string;
  stage: string | null;
  close_reason: string | null;
  approach_step: string | null;
}

/**
 * The lead the board reads for a company: its newest open lead, else its newest lead; of two equally new leads the one
 * with the higher id (the order `set_tracker_status` uses). Null when it has none.
 */
export function currentLead<Lead extends { status: string; created_at: string; id?: number }>(leads: readonly Lead[]): Lead | null {
  let best: Lead | null = null;
  for (const lead of leads) {
    if (best === null) { best = lead; continue; }
    const open = lead.status === 'open';
    const bestOpen = best.status === 'open';
    const newer = lead.created_at > best.created_at
      || (lead.created_at === best.created_at && lead.id !== undefined && best.id !== undefined && lead.id > best.id);
    if (open !== bestOpen ? open : newer) best = lead;
  }
  return best;
}

export function boardStatus(lead: TrackerLead | null): BoardStatus {
  if (lead === null) return 'no_lead';
  switch (lead.status) {
    case 'needs_review': case 'manual_assignment': case 'verify': return 'in_review';
    case 'deferred': return 'deferred';
    case 'rejected': return 'rejected';
    case 'won': return 'won';
    case 'lost':
      return lead.close_reason === 'not_interested' || lead.close_reason === 'no_answer' || lead.close_reason === 'not_relevant'
        ? lead.close_reason : 'closed_other';
    default:
      if (lead.stage === 'meeting') return 'meeting';
      if (lead.stage === 'quote') return 'proposal';
      return APPROACH_STEPS.find((step) => step === lead.approach_step) ?? 'not_started';
  }
}

/**
 * What a tracker status means on a lead. `stage` and `approach_step` null mean "keep what the lead has"
 * (a closed lead keeps its stage; a lead in a meeting keeps how the approach went).
 */
export function trackerFields(status: TrackerStatus): {
  status: 'open' | 'lost'; stage: LeadStage | null; approach_step: ApproachStep | null; close_reason: CloseReason | null;
} {
  switch (status) {
    case 'meeting': return { status: 'open', stage: 'meeting', approach_step: null, close_reason: null };
    case 'proposal': return { status: 'open', stage: 'quote', approach_step: null, close_reason: null };
    case 'not_interested': case 'no_answer': case 'not_relevant':
      return { status: 'lost', stage: null, approach_step: null, close_reason: status };
    default: return { status: 'open', stage: 'approach', approach_step: status, close_reason: null };
  }
}
