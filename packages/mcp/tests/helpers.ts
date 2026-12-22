import { callTool } from '../src/protocol.ts';
import { context, type FakeDb } from './fakeDb.ts';

/** Calls a tool as Claude would and returns its answer: the parsed JSON, or the error text with isError. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the tests read into parsed JSON of any shape
export async function call(db: FakeDb, name: string, args: Record<string, unknown> = {}): Promise<{ isError: boolean; value: any }> {
  const result = await callTool(name, args, context(db));
  if (!result) throw new Error(`no tool ${name}`);
  const text = result.content[0]?.text ?? '';
  return { isError: result.isError, value: result.isError ? text : JSON.parse(text) };
}
