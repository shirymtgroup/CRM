// Every read of the Review screen: the leads of one view with their evidence, and the number waiting for a decision
// (the navigation badge). Decisions and owners are written through the leads feature (`decide_lead`, `assign_lead`).

import { queryOptions } from '@tanstack/react-query';
import { AWAITING_REVIEW, type LeadStatus } from '@ymt/domain';
import { fetchLeadsWithEvidence, type LeadEvidence } from '@/features/leads/index.ts';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrapCount } from '@/shared/supabase/index.ts';

/** The views of the screen: waiting for a decision, sent to verify, deferred, rejected (rule R-VIEW-01). */
export const REVIEW_VIEWS = ['review', 'verify', 'deferred', 'rejected'] as const;
export type ReviewView = (typeof REVIEW_VIEWS)[number];
export const VIEW_STATUSES: Record<ReviewView, readonly LeadStatus[]> = {
  review: AWAITING_REVIEW,
  verify: ['verify'],
  deferred: ['deferred'],
  rejected: ['rejected'],
};
/** At most this many leads per view (rule R-VIEW-01). */
export const REVIEW_LIMIT = 300;

export function isReviewView(value: string | null): value is ReviewView {
  return REVIEW_VIEWS.some((view) => view === value);
}

/** The leads of one view with their evidence, company facts and people; the screen orders them by score. */
export function reviewQueueQuery(view: ReviewView) {
  return queryOptions({
    queryKey: ['leads', 'review', view],
    queryFn: (): Promise<LeadEvidence[]> => fetchLeadsWithEvidence(VIEW_STATUSES[view], REVIEW_LIMIT),
  });
}

/** How many leads wait for a decision by this person or for anyone to own them: the Review badge. */
export function reviewCountQuery(personId: string) {
  return queryOptions({
    queryKey: ['leads', 'review', 'count', personId],
    queryFn: async (): Promise<number> => unwrapCount(await supabase.from('leads').select('id', { count: 'exact', head: true })
      .in('status', [...AWAITING_REVIEW]).or(`owner_id.eq.${personId},owner_id.is.null`)),
  });
}
