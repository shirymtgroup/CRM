// Today's drafts: those that wait for this person's approval, by the same rule and from the same read as the badge and
// the "Mine" list of Outreach, so that the row, the badge and the list it opens always agree. The rest of Today comes
// from the lead-flow board, the meetings and the person's open tasks, read by those features.

import { queryOptions } from '@tanstack/react-query';
import { WAITING_STATUSES, isMine, outreachQueueQuery, type QueueDraft } from '@/features/outreach/index.ts';

export type PendingDraft = Pick<QueueDraft, 'id' | 'lead_id'>;

/** The drafts that wait for this person to approve: on a lead they own, or written by them for a lead nobody owns. */
export function myPendingDraftsQuery({ userId }: { userId: string }) {
  return queryOptions({
    ...outreachQueueQuery(WAITING_STATUSES),
    select: (drafts: QueueDraft[]): PendingDraft[] => drafts.filter((draft) => draft.status === 'pending' && isMine(draft, userId)),
  });
}
