// The HTTP side of the server (MCP Streamable HTTP, stateless) and its protection as an OAuth 2.1 resource server:
//  * GET …/oauth-protected-resource (also …/.well-known/oauth-protected-resource): the Protected Resource Metadata
//    (RFC 9728) that points MCP clients at Supabase Auth, the authorization server;
//  * a request without a valid token: 401 with WWW-Authenticate: Bearer resource_metadata="…";
//  * a token that is not an agent's (no client_id claim, e.g. a person's own browser session): 401 invalid_token;
//  * POST with a JSON-RPC message: answered as application/json. GET (a server-sent event stream) and DELETE: 405.
// The URLs follow @supabase/server's withOAuthProtectedResource: the external origin from X-Forwarded-* (the Edge
// Functions gateway sets them), the path /functions/v1/<function>, and the issuer <origin>/auth/v1.

import type { Db } from './db.ts';
import { handleMessage, RPC, type JsonRpcResponse } from './protocol.ts';
import type { Caller, ToolContext } from './tool.ts';

export interface McpEnv {
  /** The address the function reaches Supabase at (SUPABASE_URL; inside the platform it may be an internal one). */
  supabaseUrl: string;
  /** The publishable (or legacy anon) key: public by design, it bypasses nothing. */
  publishableKey: string;
  /** The function's name in the URL (SUPABASE_FUNCTION_SLUG), default "mcp". */
  functionSlug?: string;
  /** The project's public URL when the request cannot tell it (SUPABASE_PUBLIC_URL). */
  publicUrl?: string;
}

export interface TokenClaims {
  sub?: string;
  email?: string;
  role?: string;
  client_id?: string;
  iss?: string;
  exp?: number;
}

/** A Supabase client as createClient() of @supabase/supabase-js makes it, reduced to what is used here. */
export interface SupabaseLike extends Db {
  auth: { getClaims(jwt?: string): Promise<{ data: { claims: TokenClaims } | null; error: { message: string } | null }> };
}

export type CreateClient = (url: string, key: string, options: {
  global: { headers: Record<string, string> };
  auth: { persistSession: boolean; autoRefreshToken: boolean; detectSessionInUrl: boolean };
}) => unknown;

/** Reads the function's environment. Supabase sets SUPABASE_URL and SUPABASE_PUBLISHABLE_KEYS ({"default": …}) or SUPABASE_ANON_KEY. */
export function readEnv(get: (name: string) => string | undefined): McpEnv {
  const supabaseUrl = get('SUPABASE_URL');
  let publishableKey: string | undefined;
  const keys = get('SUPABASE_PUBLISHABLE_KEYS');
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, unknown>;
      const first = parsed.default ?? Object.values(parsed)[0];
      if (typeof first === 'string') publishableKey = first;
    } catch {
      publishableKey = undefined;
    }
  }
  publishableKey ??= get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !publishableKey) throw new Error('SUPABASE_URL and a publishable key (SUPABASE_PUBLISHABLE_KEYS or SUPABASE_ANON_KEY) must be set.');
  const slug = get('SUPABASE_FUNCTION_SLUG');
  const publicUrl = get('SUPABASE_PUBLIC_URL');
  return { supabaseUrl, publishableKey, ...(slug ? { functionSlug: slug } : {}), ...(publicUrl ? { publicUrl } : {}) };
}

const trimSlash = (value: string) => value.replace(/\/+$/, '');

/** The external origin of the request (as the client sees it). */
export function externalOrigin(request: Request, env: McpEnv): string {
  if (env.publicUrl) return trimSlash(env.publicUrl);
  const address = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') ?? address.host;
  const proto = (request.headers.get('x-forwarded-proto') ?? address.protocol.replace(':', '')).toLowerCase();
  const forwardedPort = host.includes(':') ? null : request.headers.get('x-forwarded-port');
  const port = forwardedPort && !((proto === 'https' && forwardedPort === '443') || (proto === 'http' && forwardedPort === '80')) ? `:${forwardedPort}` : '';
  return `${proto}://${host}${port}`;
}

export function resourceUrl(request: Request, env: McpEnv): string {
  return `${externalOrigin(request, env)}/functions/v1/${env.functionSlug ?? 'mcp'}`;
}

export const metadataUrl = (request: Request, env: McpEnv): string => `${resourceUrl(request, env)}/oauth-protected-resource`;
export const authorizationServer = (request: Request, env: McpEnv): string => `${externalOrigin(request, env)}/auth/v1`;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
  'Access-Control-Expose-Headers': 'www-authenticate, mcp-session-id',
};

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', ...CORS, ...headers },
});

function challenge(request: Request, env: McpEnv, error?: { code: string; description: string }): Response {
  const parts = [`resource_metadata="${metadataUrl(request, env)}"`];
  if (error) parts.push(`error="${error.code}"`, `error_description="${error.description.replace(/["\\]/g, '')}"`);
  return json({ error: error?.code ?? 'unauthorized', error_description: error?.description ?? 'Sign in through your MCP client to use the YMT CRM.' },
    401, { 'WWW-Authenticate': `Bearer ${parts.join(', ')}` });
}

export interface HandlerOptions {
  env: McpEnv;
  createClient: CreateClient;
  now?: () => Date;
}

/** The fetch handler of the Supabase function: Deno.serve(createMcpHandler({ env, createClient })). */
export function createMcpHandler({ env, createClient, now = () => new Date() }: HandlerOptions): (request: Request) => Promise<Response> {
  return async (request) => {
    const path = new URL(request.url).pathname;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (path.endsWith('/oauth-protected-resource')) {
      if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET, OPTIONS' });
      return json({
        resource: resourceUrl(request, env),
        authorization_servers: [authorizationServer(request, env)],
        bearer_methods_supported: ['header'],
        resource_name: 'YMT CRM',
      });
    }

    const header = request.headers.get('authorization') ?? '';
    const token = /^Bearer\s+(\S+)$/i.exec(header)?.[1];
    if (!token) return challenge(request, env);

    const client = createClient(env.supabaseUrl, env.publishableKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }) as SupabaseLike;
    const { data, error } = await client.auth.getClaims(token);
    const claims = data?.claims;
    if (error || !claims?.sub) return challenge(request, env, { code: 'invalid_token', description: error?.message ?? 'The token is not valid.' });
    if (!claims.client_id) {
      return challenge(request, env, { code: 'invalid_token', description: 'This server accepts only tokens issued to an agent through the YMT sign-in (OAuth).' });
    }

    if (request.method === 'GET' || request.method === 'DELETE') {
      return json({ error: 'This server is stateless: send each message with POST.' }, 405, { Allow: 'POST, OPTIONS' });
    }
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST, OPTIONS' });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ jsonrpc: '2.0', id: null, error: { code: RPC.parse, message: 'The body is not JSON.' } }, 400);
    }
    const caller: Caller = { userId: claims.sub, email: claims.email ?? null, clientId: claims.client_id };
    const context: ToolContext = { db: client, caller, now };
    const messages = Array.isArray(body) ? body : [body];
    const answers = (await Promise.all(messages.map((message) => handleMessage(message, context)))).filter((answer): answer is JsonRpcResponse => answer !== null);
    if (answers.length === 0) return new Response(null, { status: 202, headers: CORS });
    return json(Array.isArray(body) ? answers : answers[0]);
  };
}
