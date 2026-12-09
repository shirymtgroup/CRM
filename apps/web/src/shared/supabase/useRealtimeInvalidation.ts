import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from './client.ts';

const CHANNEL = 'public-changes';

/**
 * Live updates: when any row of a public table changes (by anyone, an agent included), every query whose key starts
 * with that table's name is refreshed. Mounted once, in the app shell. It relies on the convention that a query key
 * starts with the table it reads, e.g. ['companies', 'list', filters].
 */
export function useRealtimeInvalidation(): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    const channel = supabase
      .channel(CHANNEL)
      .on('postgres_changes', { event: '*', schema: 'public' }, (change) => {
        void queryClient.invalidateQueries({ queryKey: [change.table] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
}
