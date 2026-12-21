// Today's own read: the drafts the signed-in person wrote (or their agent wrote for them) that wait for approval.
// The rest of Today comes from the lead-flow board and the person's open tasks, read by those features.

import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrap } from '@/shared/supabase/index.ts';
import type { Tables } from '@/shared/supabase/index.ts';

/** More than one person can have waiting; the list only needs to know which leads they are about. */
const DRAFTS_LIMIT = 200;

export type PendingDraft = Pick<Tables<'drafts'>, 'id' | 'lead_id'>;

/** The drafts this person wrote (or their agent wrote for them) that wait for approval, oldest first. */
export function myPendingDraftsQuery({ userId }: { userId: string }) {
  return queryOptions({
    queryKey: ['drafts', 'pending', userId],
    queryFn: async (): Promise<PendingDraft[]> => unwrap(await supabase.from('drafts')
      .select('id, lead_id').eq('status', 'pending').eq('created_by', userId).order('created_at').limit(DRAFTS_LIMIT)),
  });
}
