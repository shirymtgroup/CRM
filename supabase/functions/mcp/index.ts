// The YMT CRM's MCP server for agents: a person's own Claude works in the CRM as that person, marked as an agent.
// All the logic is in packages/mcp (tested under Node); this file only wires it to Deno and supabase-js.
// It never uses a secret key: every database call carries the caller's own OAuth token, so the access policies apply.
// docs/AGENT_ACCESS.md explains the sign-in, the tools and how to switch it on.

import { createClient } from '@supabase/supabase-js';
import { createMcpHandler, readEnv, type CreateClient } from '../../../packages/mcp/src/index.ts';

Deno.serve(createMcpHandler({
  env: readEnv((name) => Deno.env.get(name)),
  createClient: createClient as unknown as CreateClient,
}));
