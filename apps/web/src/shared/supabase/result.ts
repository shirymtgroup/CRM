// Supabase answers with { data, error } instead of throwing. These helpers turn an answer into data-or-throw,
// so TanStack Query and useAction see a normal Error with a message a person can read.

export interface SupabaseFailure {
  message: string;
  details?: string | null;
  hint?: string | null;
  code?: string;
}

export class SupabaseError extends Error {
  readonly code: string | undefined;

  constructor(failure: SupabaseFailure) {
    super([failure.message, failure.details, failure.hint].filter(Boolean).join(' – '));
    this.name = 'SupabaseError';
    this.code = failure.code;
  }
}

export type DataResult<Data> = { data: Data; error: null } | { data: null; error: SupabaseFailure };

/** The rows of a query or the value of a database function; throws when Supabase reported an error. */
export function unwrap<Data>(result: DataResult<Data>): Data {
  if (result.error) throw new SupabaseError(result.error);
  return result.data;
}

/** The number from a `select('*', { count: 'exact', head: true })` query. */
export function unwrapCount(result: { count: number | null; error: SupabaseFailure | null }): number {
  if (result.error) throw new SupabaseError(result.error);
  if (result.count === null) throw new Error('The query did not ask for a count');
  return result.count;
}

/** For answers whose data is not null on failure (sign-in, sign-out): throws when there is an error. */
export function throwIfError(error: SupabaseFailure | null): void {
  if (error) throw new SupabaseError(error);
}
