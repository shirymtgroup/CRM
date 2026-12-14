// A stand-in for a Supabase query builder: every method returns the same builder and is recorded, and awaiting the
// builder gives the answer the test chose. Use it to check the shape of a query without a database:
//   const { companies } = answerTables({ companies: { data: [], error: null } });
//   await fetchCompanies();
//   expect(companies[0].calls).toContainEqual(['eq', 'is_client', true]);

import { QueryClient, type QueryFunction, type QueryKey, type SkipToken } from '@tanstack/react-query';
import { fakeSupabase } from './fakeSupabase.ts';

const METHODS = ['select', 'insert', 'update', 'delete', 'upsert', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'is', 'not', 'or',
  'like', 'ilike', 'order', 'limit', 'range', 'single', 'maybeSingle'] as const;
type Method = (typeof METHODS)[number];

export type FakeCall = [method: Method, ...args: unknown[]];
export type FakeAnswer = { data: unknown; error: null | { message: string; code?: string; details?: string }; count?: number | null };

export type FakeQuery = Record<Method, (...args: unknown[]) => FakeQuery> & PromiseLike<FakeAnswer> & {
  /** Every call made on the builder, in order. */
  calls: FakeCall[];
  /** The arguments of the first call of a method, or undefined when it was never called. */
  argsOf: (method: Method) => unknown[] | undefined;
};

export function fakeQuery(answer: FakeAnswer = { data: null, error: null }): FakeQuery {
  const calls: FakeCall[] = [];
  const query = {
    calls,
    argsOf: (method: Method) => calls.find((call) => call[0] === method)?.slice(1),
    then: (...handlers: Parameters<PromiseLike<FakeAnswer>['then']>) => Promise.resolve(answer).then(...handlers),
  } as unknown as FakeQuery;
  for (const method of METHODS) {
    query[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return query;
    };
  }
  return query;
}

/**
 * Makes `supabase.from(table)` answer per table. Returns, per table, the builders handed out, in the order of the
 * `from()` calls. A table that was not listed answers with an error, so a forgotten answer fails loudly.
 */
export function answerTables<Table extends string>(answers: Record<Table, FakeAnswer>): Record<Table, FakeQuery[]> {
  const handed = Object.fromEntries(Object.keys(answers).map((table) => [table, []])) as unknown as Record<Table, FakeQuery[]>;
  fakeSupabase.from.mockImplementation((table: string) => {
    if (!(table in answers)) return fakeQuery({ data: null, error: { message: `No fake answer for table ${table}` } });
    const query = fakeQuery(answers[table as Table]);
    handed[table as Table].push(query);
    return query;
  });
  return handed;
}

export const ok = (data: unknown, count: number | null = null): FakeAnswer => ({ data, error: null, count });
export const failed = (message: string): FakeAnswer => ({ data: null, error: { message } });

/** Runs a `queryOptions(...)` once, as a screen's `useQuery` would, and gives its data (after `select`, if it has one). */
export async function runQuery<Data, Selected = Data, Key extends QueryKey = QueryKey>(
  options: { queryKey: Key; queryFn?: QueryFunction<Data, Key> | SkipToken; select?: (data: Data) => Selected },
): Promise<Selected> {
  const { queryKey, queryFn, select } = options;
  if (typeof queryFn !== 'function') throw new Error('The query has no queryFn.');
  const data = await new QueryClient({ defaultOptions: { queries: { retry: false } } }).fetchQuery({ queryKey, queryFn });
  return select ? select(data) : (data as unknown as Selected);
}
