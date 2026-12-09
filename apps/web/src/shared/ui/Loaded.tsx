import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { ErrorBox, SkeletonRows } from './Feedback.tsx';

interface LoadedProps<Data> {
  query: Pick<UseQueryResult<Data, Error>, 'data' | 'error' | 'refetch'>;
  /** Shown until the first data arrives. Default: a few skeleton rows. */
  skeleton?: ReactNode;
  children: (data: Data) => ReactNode;
}

/**
 * Skeleton, error (with retry) or children(data) for a TanStack Query result.
 * Data already on screen stays there while a refetch runs or fails, so a list never flickers back to a skeleton.
 */
export function Loaded<Data>({ query, skeleton, children }: LoadedProps<Data>) {
  if (query.data !== undefined) return children(query.data);
  if (query.error) return <ErrorBox message={query.error.message} onRetry={() => { void query.refetch(); }} />;
  return skeleton ?? <SkeletonRows />;
}
