// Today's own read: the drafts the signed-in person wrote (or their agent wrote for them) that wait for approval.
// The rest of Today comes from the lead-flow board and the person's open tasks, read by those features.

import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/shared/supabase/client.ts';
import { unwrap } from '@/shared/supabase/index.ts';
import type { Tables } from '@/shared/supabase/index.ts';

/** How many items a short list shows. */
export const SHORT_LIST_LENGTH = 5;

/** A count with the first few items, for a tile with a short list under it. */
export interface ShortList<Item> {
  count: number;
  items: Item[];
}

export type PendingDraft = Pick<Tables<'drafts'>, 'id' | 'kind' | 'channel' | 'subject' | 'created_at' | 'lead_id'> & {
  company: Pick<Tables<'companies'>, 'id' | 'name'> | null;
  contact: Pick<Tables<'contacts'>, 'id' | 'full_name'> | null;
};

/** The drafts this person wrote (or their agent wrote for them) that wait for approval, oldest first. */
export function myPendingDraftsQuery({ userId }: { userId: string }) {
  return queryOptions({
    queryKey: ['drafts', 'pending', userId],
    queryFn: async (): Promise<ShortList<PendingDraft>> => {
      const answer = await supabase.from('drafts')
        .select('id, kind, channel, subject, created_at, lead_id, company:companies(id, name), contact:contacts(id, full_name)', { count: 'exact' })
        .eq('status', 'pending').eq('created_by', userId)
        .order('created_at').limit(SHORT_LIST_LENGTH);
      const items: PendingDraft[] = unwrap(answer);
      return { count: answer.count ?? items.length, items };
    },
  });
}
