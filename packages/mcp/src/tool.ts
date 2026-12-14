// What a tool is: a name, a description Claude reads, a JSON schema for its input and a handler that calls Supabase as
// the signed-in person. Tools hold no rules of their own beyond checking their input: the database decides.

import type { Db } from './db.ts';
import type { JsonSchema } from './schema.ts';

/** Who is calling: the person the token belongs to, and the OAuth client (their agent) that holds it. */
export interface Caller {
  userId: string;
  email: string | null;
  clientId: string;
}

export interface ToolContext {
  db: Db;
  caller: Caller;
  now: () => Date;
}

export interface ToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  annotations: ToolAnnotations;
  run(args: Record<string, unknown>, context: ToolContext): Promise<unknown>;
}

interface ToolSpec<Args> {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  /** Reads only. A tool that writes always adds or proposes, never deletes or overwrites. */
  readOnly: boolean;
  run(args: Args, context: ToolContext): Promise<unknown>;
}

/** A tool whose handler receives its arguments already checked against the schema (see schema.ts validate). */
export function defineTool<Args>(spec: ToolSpec<Args>): Tool {
  return {
    name: spec.name,
    title: spec.title,
    description: spec.description,
    inputSchema: spec.inputSchema,
    annotations: { title: spec.title, readOnlyHint: spec.readOnly, destructiveHint: false, idempotentHint: spec.readOnly, openWorldHint: false },
    run: (args, context) => spec.run(args as Args, context),
  };
}

/** The range() bounds of a page. */
export const bounds = (paging: { limit: number; offset: number }): [number, number] => [paging.offset, paging.offset + paging.limit - 1];

/** A page of rows with what is needed to ask for the next one. */
export function paged<Row>(rows: Row[], total: number | null, paging: { limit: number; offset: number }) {
  const next = total !== null && paging.offset + rows.length < total ? paging.offset + rows.length : null;
  return { total, offset: paging.offset, rows, next_offset: next };
}

/** Text that goes into a PostgREST or() filter: the characters that separate its parts are removed. */
export const filterText = (value: string): string => value.replace(/[,()*%\\"]/g, ' ').trim();
