// A stand-in for the Supabase client: from(table) hands out a recording query builder whose answer the test chose,
// rpc(fn, args) answers per function. Nothing reaches a network. A table or function without an answer fails loudly.

import type { Db, DbResult, Query } from '../src/db.ts';
import type { SupabaseLike, TokenClaims } from '../src/http.ts';

export type Call = [method: string, ...args: unknown[]];

export interface FakeQuery extends Query {
  table: string;
  calls: Call[];
  argsOf(method: string): unknown[] | undefined;
}

const METHODS = ['select', 'insert', 'eq', 'neq', 'in', 'is', 'gte', 'lte', 'ilike', 'or', 'overlaps', 'contains', 'order', 'limit', 'range',
  'single', 'maybeSingle'];

export const ok = (data: unknown, count: number | null = null): DbResult => ({ data, error: null, count });
export const refused = (message: string, code?: string): DbResult => ({ data: null, error: { message, ...(code ? { code } : {}) } });

type Answer = DbResult | ((query: FakeQuery) => DbResult);

export class FakeDb implements Db {
  readonly queries: FakeQuery[] = [];
  readonly rpcCalls: [string, Record<string, unknown> | undefined][] = [];
  private readonly tables = new Map<string, Answer[]>();
  private readonly functions = new Map<string, Answer[]>();
  claims: TokenClaims | null = { sub: 'user-1', email: 'shir@ymt.example', role: 'authenticated', client_id: 'client-1' };

  /** Answers for a table, used in order; the last one repeats. */
  table(name: string, ...answers: Answer[]): this {
    this.tables.set(name, answers);
    return this;
  }

  fn(name: string, ...answers: Answer[]): this {
    this.functions.set(name, answers);
    return this;
  }

  private next(map: Map<string, Answer[]>, name: string): Answer {
    const answers = map.get(name);
    if (!answers || answers.length === 0) return refused(`No fake answer for ${name}`);
    return answers.length > 1 ? answers.shift() as Answer : answers[0] as Answer;
  }

  from(table: string): Query {
    const answer = this.next(this.tables, table);
    const calls: Call[] = [];
    const query = {
      table, calls,
      argsOf: (method: string) => calls.find((call) => call[0] === method)?.slice(1),
      then: (resolve?: (value: DbResult) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(typeof answer === 'function' ? answer(query as unknown as FakeQuery) : answer).then(resolve, reject),
    } as unknown as FakeQuery;
    for (const method of METHODS) {
      (query as unknown as Record<string, unknown>)[method] = (...args: unknown[]) => {
        calls.push([method, ...args]);
        return query;
      };
    }
    this.queries.push(query);
    return query;
  }

  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<DbResult> {
    this.rpcCalls.push([fn, args]);
    const answer = this.next(this.functions, fn);
    return Promise.resolve(typeof answer === 'function' ? answer({ table: fn } as FakeQuery) : answer);
  }

  /** The queries made on one table, in order. */
  on(table: string): FakeQuery[] {
    return this.queries.filter((query) => query.table === table);
  }

  readonly auth = {
    getClaims: async (_jwt?: string) => (this.claims
      ? { data: { claims: this.claims }, error: null }
      : { data: null, error: { message: 'invalid JWT: unable to parse or verify signature' } }),
  };
}

export const asClient = (db: FakeDb): SupabaseLike => db;

export const context = (db: FakeDb) => ({
  db, caller: { userId: 'user-1', email: 'shir@ymt.example', clientId: 'client-1' }, now: () => new Date('2026-12-14T10:00:00Z'),
});
