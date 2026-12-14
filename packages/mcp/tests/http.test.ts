import { describe, expect, it } from 'vitest';
import { createMcpHandler, readEnv, type CreateClient } from '../src/http.ts';
import { PROTOCOL_VERSIONS, TOOLS } from '../src/protocol.ts';
import { FakeDb } from './fakeDb.ts';

const env = { supabaseUrl: 'http://kong:8000', publishableKey: 'sb_publishable_test' };
const FORWARDED = { 'x-forwarded-host': 'abc.supabase.co', 'x-forwarded-proto': 'https' };

function serve(db = new FakeDb()) {
  const made: { url: string; key: string; headers: Record<string, string> }[] = [];
  const createClient: CreateClient = (url, key, options) => {
    made.push({ url, key, headers: options.global.headers });
    return db;
  };
  return { handler: createMcpHandler({ env, createClient }), made, db };
}

const rpc = (body: unknown, headers: Record<string, string> = { authorization: 'Bearer token-1' }) =>
  new Request('http://localhost/mcp', { method: 'POST', headers: { 'content-type': 'application/json', ...FORWARDED, ...headers }, body: JSON.stringify(body) });

describe('the OAuth protected resource', () => {
  it('serves its metadata, pointing at Supabase Auth, without a token', async () => {
    const { handler } = serve();
    for (const path of ['/mcp/oauth-protected-resource', '/mcp/.well-known/oauth-protected-resource']) {
      const response = await handler(new Request(`http://localhost${path}`, { headers: FORWARDED }));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        resource: 'https://abc.supabase.co/functions/v1/mcp', authorization_servers: ['https://abc.supabase.co/auth/v1'],
        bearer_methods_supported: ['header'], resource_name: 'YMT CRM',
      });
    }
    expect((await handler(new Request('http://localhost/mcp/oauth-protected-resource', { method: 'POST' }))).status).toBe(405);
  });

  it('answers 401 with the metadata address when there is no token', async () => {
    const { handler, made } = serve();
    const response = await handler(rpc({ jsonrpc: '2.0', id: 1, method: 'ping' }, {}));
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toBe('Bearer resource_metadata="https://abc.supabase.co/functions/v1/mcp/oauth-protected-resource"');
    expect(made).toEqual([]);
  });

  it('refuses an invalid token and a token that is not an agent\'s', async () => {
    const db = new FakeDb();
    db.claims = null;
    let response = await serve(db).handler(rpc({ jsonrpc: '2.0', id: 1, method: 'ping' }));
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toContain('error="invalid_token"');
    db.claims = { sub: 'user-1', role: 'authenticated' };
    response = await serve(db).handler(rpc({ jsonrpc: '2.0', id: 1, method: 'ping' }));
    expect(response.status).toBe(401);
    expect((await response.json()).error_description).toContain('only tokens issued to an agent');
  });

  it('uses the publishable key and the caller\'s token, never another key', async () => {
    const { handler, made } = serve();
    expect((await handler(rpc({ jsonrpc: '2.0', id: 1, method: 'ping' }))).status).toBe(200);
    expect(made).toEqual([{ url: 'http://kong:8000', key: 'sb_publishable_test', headers: { Authorization: 'Bearer token-1' } }]);
  });

  it('takes the origin from a public URL or the request, and the port when it is not the default', async () => {
    const withPublic = createMcpHandler({ env: { ...env, publicUrl: 'https://crm.example.com/', functionSlug: 'agent' }, createClient: () => new FakeDb() });
    let response = await withPublic(new Request('http://localhost/agent/oauth-protected-resource'));
    expect((await response.json()).resource).toBe('https://crm.example.com/functions/v1/agent');
    const local = createMcpHandler({ env, createClient: () => new FakeDb() });
    response = await local(new Request('http://127.0.0.1/mcp/oauth-protected-resource', { headers: { 'x-forwarded-port': '54321' } }));
    expect((await response.json()).authorization_servers).toEqual(['http://127.0.0.1:54321/auth/v1']);
  });
});

describe('the Streamable HTTP transport (stateless)', () => {
  it('answers a CORS preflight and refuses GET and DELETE', async () => {
    const { handler } = serve();
    expect((await handler(new Request('http://localhost/mcp', { method: 'OPTIONS' }))).status).toBe(204);
    const get = await handler(new Request('http://localhost/mcp', { headers: { authorization: 'Bearer t' } }));
    expect(get.status).toBe(405);
    expect((await handler(new Request('http://localhost/mcp', { method: 'PUT', headers: { authorization: 'Bearer t' } }))).status).toBe(405);
  });

  it('initializes with the version the client asks for, or the newest', async () => {
    const { handler } = serve();
    let body = await (await handler(rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }))).json();
    expect(body.result.protocolVersion).toBe('2025-06-18');
    expect(body.result.capabilities).toEqual({ tools: { listChanged: false }, prompts: { listChanged: false } });
    expect(body.result.instructions).toContain('Nothing is ever sent by the CRM');
    body = await (await handler(rpc({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }))).json();
    expect(body.result.protocolVersion).toBe(PROTOCOL_VERSIONS[0]);
  });

  it('accepts notifications with 202 and no body', async () => {
    const response = await serve().handler(rpc({ jsonrpc: '2.0', method: 'notifications/initialized' }));
    expect(response.status).toBe(202);
    expect(await response.text()).toBe('');
  });

  it('lists the tools with their schemas and marks the read-only ones', async () => {
    const body = await (await serve().handler(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }))).json();
    const names = body.result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(TOOLS.map((tool) => tool.name));
    for (const expected of ['list_search_templates', 'get_search_template', 'start_search_session', 'check_company', 'submit_lead',
      'record_skipped_company', 'finish_search_session', 'search_companies', 'get_company', 'get_lead', 'list_leads', 'list_drafts', 'list_tasks',
      'list_search_sessions', 'suggest_contact', 'create_draft_message', 'add_note', 'create_task']) expect(names).toContain(expected);
    const check = body.result.tools.find((tool: { name: string }) => tool.name === 'check_company');
    expect(check.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(check.inputSchema.required).toEqual(['name']);
    for (const tool of body.result.tools) expect(tool.annotations.destructiveHint).toBe(false);
  });

  it('answers a batch, and explains bad messages', async () => {
    const { handler } = serve();
    const batch = await (await handler(rpc([{ jsonrpc: '2.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/x' }, { jsonrpc: '2.0', id: 2, method: 'nope' }]))).json();
    expect(batch).toEqual([{ jsonrpc: '2.0', id: 1, result: {} }, { jsonrpc: '2.0', id: 2, error: { code: -32601, message: 'Method not found: nope' } }]);
    const notJson = await handler(new Request('http://localhost/mcp', { method: 'POST', headers: { authorization: 'Bearer t' }, body: '{' }));
    expect(notJson.status).toBe(400);
    expect((await notJson.json()).error.code).toBe(-32700);
    expect((await (await handler(rpc({ id: 1 }))).json()).error.code).toBe(-32600);
    expect((await handler(rpc({ jsonrpc: '2.0', id: 9, result: {} }))).status).toBe(202);
    expect((await (await handler(rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'nope' } }))).json()).error.code).toBe(-32602);
    expect((await (await handler(rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: {} }))).json()).error.code).toBe(-32602);
    expect((await (await handler(rpc({ jsonrpc: '2.0', id: 5, method: 'prompts/get', params: {} }))).json()).error.code).toBe(-32602);
    expect((await (await handler(rpc({ jsonrpc: '2.0', id: 6, method: 'resources/list' }))).json()).result).toEqual({ resources: [] });
    expect((await (await handler(rpc({ jsonrpc: '2.0', id: 7, method: 'resources/templates/list' }))).json()).result).toEqual({ resourceTemplates: [] });
  });

  it('turns an unexpected failure into an internal error', async () => {
    const db = new FakeDb().table('search_templates', () => { throw new Error('boom'); });
    const body = await (await serve(db).handler(rpc({ jsonrpc: '2.0', id: 1, method: 'prompts/list' }))).json();
    expect(body.error).toEqual({ code: -32603, message: 'boom' });
  });
});

describe('readEnv', () => {
  it('reads the publishable key from SUPABASE_PUBLISHABLE_KEYS, else the anon key', () => {
    const vars: Record<string, string> = { SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_x"}', SUPABASE_FUNCTION_SLUG: 'mcp' };
    expect(readEnv((name) => vars[name])).toEqual({ supabaseUrl: 'https://abc.supabase.co', publishableKey: 'sb_publishable_x', functionSlug: 'mcp' });
    expect(readEnv((name) => ({ SUPABASE_URL: 'u', SUPABASE_PUBLISHABLE_KEYS: 'not json', SUPABASE_ANON_KEY: 'anon', SUPABASE_PUBLIC_URL: 'https://p' } as Record<string, string>)[name]))
      .toEqual({ supabaseUrl: 'u', publishableKey: 'anon', publicUrl: 'https://p' });
    expect(() => readEnv(() => undefined)).toThrow('must be set');
  });
});
