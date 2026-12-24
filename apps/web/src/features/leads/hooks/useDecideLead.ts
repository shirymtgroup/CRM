// Deciding a lead in review, for the Review screen and the lead page. Resolves to null on success or to the
// database's reason, so a screen that already moved on (the review queue) can still say what went wrong.

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { decideLead, type LeadDecision } from '../api.ts';

/**
 * What a decision changes: the lead, the task it makes or closes, the accept note, the excluded list and the company, and
 * the screens that read those: meetings, outreach (only an accepted lead can be written to) and the watch lists.
 */
export const DECISION_INVALIDATES = [['leads'], ['tasks'], ['activities'], ['exclusions'], ['companies'], ['meetings'], ['drafts'], ['watch_lists']] as const;

export function useDecideLead() {
  const queryClient = useQueryClient();
  const mutation = useMutation<unknown, Error, { id: number; choice: LeadDecision }>({
    mutationFn: ({ id, choice }) => decideLead(id, choice),
    onSettled: () => Promise.all(DECISION_INVALIDATES.map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
  const { mutateAsync } = mutation;
  async function decide(id: number, choice: LeadDecision): Promise<string | null> {
    try {
      await mutateAsync({ id, choice });
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }
  return { decide, busy: mutation.isPending };
}
