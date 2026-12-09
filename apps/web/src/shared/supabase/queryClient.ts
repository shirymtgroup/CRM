import { QueryClient } from '@tanstack/react-query';

const SECOND_MS = 1000;

/**
 * Lists and detail pages count as fresh for 30 seconds; live updates (useRealtimeInvalidation) refresh them sooner
 * when a row changes. Reference data that rarely changes sets a longer staleTime on its own query.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30 * SECOND_MS, gcTime: 5 * 60 * SECOND_MS, retry: 1, refetchOnWindowFocus: true },
    },
  });
}
