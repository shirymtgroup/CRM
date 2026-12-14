// The YMT CRM's MCP server. Served by supabase/functions/mcp; docs/AGENT_ACCESS.md explains it.
export { createMcpHandler, readEnv, resourceUrl, metadataUrl, type CreateClient, type McpEnv, type SupabaseLike, type TokenClaims } from './http.ts';
export { handleMessage, callTool, TOOLS, SERVER_INFO, PROTOCOL_VERSIONS } from './protocol.ts';
export { listPrompts, getPrompt, promptName } from './prompts.ts';
export { SERVER_INSTRUCTIONS, EVIDENCE_RULES } from './instructions.ts';
export { DbError, type Db, type DbResult, type Query } from './db.ts';
export type { Caller, Tool, ToolContext } from './tool.ts';
