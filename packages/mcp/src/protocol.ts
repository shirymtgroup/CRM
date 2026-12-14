// The MCP messages the server answers (JSON-RPC 2.0): initialize, ping, tools/list, tools/call, prompts/list,
// prompts/get. Stateless: every HTTP request carries its own token and is answered on its own, so nothing is kept
// between requests (no session id, no server-sent events, no sampling).

import { DbError } from './db.ts';
import { SERVER_INSTRUCTIONS } from './instructions.ts';
import { getPrompt, listPrompts } from './prompts.ts';
import { InputError, validate } from './schema.ts';
import type { Tool, ToolContext } from './tool.ts';
import { READ_TOOLS } from './tools/read.ts';
import { RESEARCH_TOOLS } from './tools/research.ts';
import { WRITE_TOOLS } from './tools/write.ts';

export const SERVER_INFO = { name: 'ymt-crm', title: 'YMT CRM', version: '0.1.0' };
/** Newest first. A client asking for another version gets the newest. */
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;

export const TOOLS: readonly Tool[] = [...RESEARCH_TOOLS, ...READ_TOOLS, ...WRITE_TOOLS];
const BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export type JsonRpcResponse =
  | { jsonrpc: '2.0'; id: string | number | null; result: unknown }
  | { jsonrpc: '2.0'; id: string | number | null; error: { code: number; message: string; data?: unknown } };

export const RPC = { parse: -32700, invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602, internal: -32603 } as const;

const failure = (id: string | number | null, code: number, message: string): JsonRpcResponse => ({ jsonrpc: '2.0', id, error: { code, message } });

const isRequest = (value: unknown): value is JsonRpcRequest => typeof value === 'object' && value !== null
  && (value as { jsonrpc?: unknown }).jsonrpc === '2.0' && typeof (value as { method?: unknown }).method === 'string';

/** A tool's answer as MCP content: compact JSON text, plus the same value as structured content when it is an object. */
export function toolResult(value: unknown, isError = false) {
  const textValue = typeof value === 'string' ? value : JSON.stringify(value);
  const structured = !isError && typeof value === 'object' && value !== null && !Array.isArray(value);
  return { content: [{ type: 'text', text: textValue }], ...(structured ? { structuredContent: value } : {}), isError };
}

export async function callTool(name: string, args: unknown, context: ToolContext) {
  const tool = BY_NAME.get(name);
  if (!tool) return null;
  try {
    const checked = validate(tool.inputSchema, args ?? {}) as Record<string, unknown>;
    return toolResult(await tool.run(checked, context));
  } catch (error) {
    if (error instanceof InputError || error instanceof DbError) return toolResult(error.message, true);
    return toolResult(`The tool failed: ${error instanceof Error ? error.message : String(error)}`, true);
  }
}

/** Answers one JSON-RPC message; null for a notification or a response, which get no answer. */
export async function handleMessage(message: unknown, context: ToolContext): Promise<JsonRpcResponse | null> {
  if (!isRequest(message)) {
    const looksLikeResponse = typeof message === 'object' && message !== null && ('result' in message || 'error' in message);
    return looksLikeResponse ? null : failure(null, RPC.invalidRequest, 'Not a JSON-RPC 2.0 request.');
  }
  if (message.id === undefined) return null; // a notification (notifications/initialized, cancelled …)
  const id = message.id;
  const params = message.params ?? {};
  const ok = (result: unknown): JsonRpcResponse => ({ jsonrpc: '2.0', id, result });
  try {
    switch (message.method) {
      case 'initialize': {
        const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
        const version = (PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : PROTOCOL_VERSIONS[0];
        return ok({
          protocolVersion: version,
          capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: SERVER_INSTRUCTIONS,
        });
      }
      case 'ping':
        return ok({});
      case 'tools/list':
        return ok({
          tools: TOOLS.map((tool) => ({ name: tool.name, title: tool.title, description: tool.description, inputSchema: tool.inputSchema,
            annotations: tool.annotations })),
        });
      case 'tools/call': {
        if (typeof params.name !== 'string') return failure(id, RPC.invalidParams, 'tools/call needs the tool name.');
        const result = await callTool(params.name, params.arguments, context);
        return result ? ok(result) : failure(id, RPC.invalidParams, `Unknown tool: ${params.name}`);
      }
      case 'prompts/list':
        return ok({ prompts: await listPrompts(context) });
      case 'prompts/get': {
        if (typeof params.name !== 'string') return failure(id, RPC.invalidParams, 'prompts/get needs the prompt name.');
        try {
          return ok(await getPrompt(params.name, context));
        } catch (error) {
          if (error instanceof InputError || error instanceof DbError) return failure(id, RPC.invalidParams, error.message);
          throw error;
        }
      }
      case 'resources/list':
        return ok({ resources: [] });
      case 'resources/templates/list':
        return ok({ resourceTemplates: [] });
      default:
        return failure(id, RPC.methodNotFound, `Method not found: ${message.method}`);
    }
  } catch (error) {
    return failure(id, RPC.internal, error instanceof Error ? error.message : String(error));
  }
}
