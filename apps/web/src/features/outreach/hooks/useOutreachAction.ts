// useAction for outreach changes: the same { run, busy, error, clearError }, but a refusal of the database's gates is
// put into words (every blocker, in the screen's language) instead of the database's English message.

import { useCallback } from 'react';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useI18n } from '@/shared/i18n/index.ts';
import type { Action } from '@/shared/lib/useAction.ts';
import { refusalText } from '../blockers.ts';

/** What an outreach change can change on other screens: the queue, the lead flow, timelines, people and lists. */
export const OUTREACH_INVALIDATES: readonly QueryKey[] = [['drafts'], ['leads'], ['activities'], ['contacts'], ['exclusions'], ['companies']];

export function useOutreachAction<Args extends unknown[], Result>(
  action: (...args: Args) => Promise<Result>,
  { invalidates = OUTREACH_INVALIDATES }: { invalidates?: readonly QueryKey[] } = {},
): Action<Args, Result> {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const { mutateAsync, isPending, error, reset } = useMutation<Result, Error, Args>({
    mutationFn: (args) => action(...args),
    onSuccess: () => Promise.all(invalidates.map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
  const run = useCallback((...args: Args) => mutateAsync(args).catch(() => undefined), [mutateAsync]);
  return { run, busy: isPending, error: error ? refusalText(t, error) : null, clearError: reset };
}
