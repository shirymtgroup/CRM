// The slice of the Supabase client the tools use, as a structural type: the real client (created with the publishable
// key and the caller's token, so every call runs under the access policies as that person) and the tests' fake both
// fit it. Nothing here holds a key that bypasses the policies.

export interface DbFailure {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}

export interface DbResult<Data = unknown> {
  data: Data | null;
  error: DbFailure | null;
  count?: number | null;
}

/** A PostgREST query builder: every method returns the builder; awaiting it gives the result. */
export interface Query extends PromiseLike<DbResult> {
  select(columns?: string, options?: { count?: 'exact' }): Query;
  insert(values: Record<string, unknown>): Query;
  eq(column: string, value: unknown): Query;
  neq(column: string, value: unknown): Query;
  in(column: string, values: readonly unknown[]): Query;
  is(column: string, value: null | boolean): Query;
  gte(column: string, value: unknown): Query;
  lte(column: string, value: unknown): Query;
  ilike(column: string, pattern: string): Query;
  or(filters: string): Query;
  overlaps(column: string, values: readonly string[]): Query;
  contains(column: string, value: unknown): Query;
  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }): Query;
  limit(count: number): Query;
  range(from: number, to: number): Query;
  single(): Query;
  maybeSingle(): Query;
}

export interface Db {
  from(table: string): Query;
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<DbResult>;
}

/** A refusal or failure of the database, with the Postgres error code when there is one. */
export class DbError extends Error {
  readonly code: string | undefined;
  /** The DETAIL of a database error (e.g. the id of the contact that is already there). */
  readonly detail: string | null;

  constructor(failure: DbFailure) {
    super(explain(failure));
    this.name = 'DbError';
    this.code = failure.code;
    this.detail = typeof failure.details === 'string' && failure.details !== '' ? failure.details : null;
  }
}

// The gate functions raise plain English with these codes (migration 10, "Errors"); the access policies raise 42501.
function explain(failure: DbFailure): string {
  const text = [failure.message, failure.details, failure.hint].filter((part) => typeof part === 'string' && part !== '').join(' – ');
  if (/row-level security/i.test(failure.message)) {
    return `The CRM refused this: an agent may only add and propose, and this write is not one it may make (${failure.message}).`;
  }
  switch (failure.code) {
    case '42501': return `Not allowed: ${text}`;
    case 'P0002': return `Not found: ${text}`;
    case '23514': return `Refused by a CRM rule: ${text}`;
    case '22023': return `A value is not valid: ${text}`;
    case '23505': return `Already exists: ${text}`;
    case '23503': return `It points at a record that does not exist: ${text}`;
    default: return text === '' ? 'The CRM did not answer.' : text;
  }
}

/** The data of a result, or a DbError. */
export async function rows<Data = unknown>(query: PromiseLike<DbResult>): Promise<Data> {
  const result = await query;
  if (result.error) throw new DbError(result.error);
  return result.data as Data;
}

/** The data and the exact count of a result. */
export async function page<Row = unknown>(query: PromiseLike<DbResult>): Promise<{ rows: Row[]; total: number | null }> {
  const result = await query;
  if (result.error) throw new DbError(result.error);
  return { rows: (result.data ?? []) as Row[], total: result.count ?? null };
}
