import { useCallback } from 'react';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';

export interface Action<Args extends unknown[], Result> {
  /** Resolves to the result, or to undefined when the action failed (the message is then in `error`). */
  run: (...args: Args) => Promise<Result | undefined>;
  busy: boolean;
  error: string | null;
  clearError: () => void;
}

interface ActionOptions {
  /** Query keys to refresh after success, e.g. [['companies'], ['tasks', 'open']]. */
  invalidates?: readonly QueryKey[];
}

/**
 * A change (insert, update, database function) with the state a button and an ErrorBox need:
 *   const save = useAction(saveCompany, { invalidates: [['companies']] });
 *   <Button loading={save.busy} onClick={() => save.run(values)} />  <ErrorBox message={save.error} />
 */
export function useAction<Args extends unknown[], Result>(
  action: (...args: Args) => Promise<Result>,
  { invalidates = [] }: ActionOptions = {},
): Action<Args, Result> {
  const queryClient = useQueryClient();
  const { mutateAsync, isPending, error, reset } = useMutation<Result, Error, Args>({
    mutationFn: (args) => action(...args),
    onSuccess: () => Promise.all(invalidates.map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
  const run = useCallback((...args: Args) => mutateAsync(args).catch(() => undefined), [mutateAsync]);
  return { run, busy: isPending, error: error ? error.message : null, clearError: reset };
}
