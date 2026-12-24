// Puts the fake backend between a Playwright page and "Supabase": every request to the e2e build's Supabase host
// (auth, REST, RPC, the realtime websocket) is answered here, in the test process. Nothing leaves the machine – the
// host does not exist – and a request the fake does not know is answered with an error and recorded, so the test fails.

import type { Page, Request, Route, WebSocketRoute } from '@playwright/test';
import { FakeDb, type Seed } from './db.ts';
import { PostgrestError, handleRest } from './postgrest.ts';
import { RPC, RpcError, type RpcContext } from './rpc.ts';
import type { Row } from './schema.ts';

export const SUPABASE_URL = 'https://ymt-e2e.supabase.test';
/** supabase-js keeps the session under sb-<first part of the host>-auth-token. */
export const STORAGE_KEY = 'sb-ymt-e2e-auth-token';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, HEAD, OPTIONS',
  'access-control-expose-headers': 'content-range, x-supabase-api-version',
};

export interface Consent {
  authorizationId: string;
  clientName: string;
  clientUri: string;
  redirectUri: string;
  /** Where the browser goes after approving (with a code) or denying (with access_denied). */
  approveUrl: string;
  denyUrl: string;
}

export interface BackendOptions {
  /** Signed in as seed.me with a stored session; false shows the sign-in page. */
  signedIn?: boolean;
  /** What Google sends back when the sign-in button is pressed: an error_description, or null to sign in. */
  googleRefusal?: string | null;
  consent?: Consent | null;
}

function base64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function sessionFor(user: { id: string; email: string; name: string }) {
  const expiresAt = 4_102_444_800; // 2100-01-01: never refreshed during a test, whatever the fake clock says.
  const access = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({
    sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', exp: expiresAt, iat: 1_700_000_000, session_id: 'e2e',
  })}.e2e-signature`;
  return {
    access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: expiresAt, refresh_token: 'e2e-refresh-token',
    user: {
      id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email, email_confirmed_at: '2026-12-01T08:00:00Z',
      app_metadata: { provider: 'google', providers: ['google'] }, user_metadata: { full_name: user.name, email: user.email },
      identities: [], created_at: '2026-12-01T08:00:00Z', updated_at: '2026-12-01T08:00:00Z', is_anonymous: false,
    },
  };
}

export class FakeBackend {
  readonly db: FakeDb;
  /** Requests the fake could not answer: a test fails when this is not empty. */
  readonly unhandled: string[] = [];
  /** Every RPC called, in order, with its arguments. */
  readonly calls: { name: string; args: Row }[] = [];
  private readonly failures = new Map<string, RpcError[]>();
  private readonly options: Required<BackendOptions>;

  constructor(seed: Seed, options: BackendOptions = {}) {
    this.db = new FakeDb(seed);
    this.options = { signedIn: true, googleRefusal: null, consent: null, ...options };
  }

  /** The next call of `name` is refused by the "database" with this error (once). */
  failNext(name: string, error: { message: string; code?: string; details?: string; status?: number }): void {
    const list = this.failures.get(name) ?? [];
    list.push(new RpcError(error.status ?? 400, error.code ?? 'P0001', error.message, error.details ?? null));
    this.failures.set(name, list);
  }

  private me() {
    const profile = this.db.find('profiles', this.db.me);
    return { id: this.db.me, email: String(profile?.email ?? 'unlisted@example.com'), name: String(profile?.display_name ?? 'Unlisted') };
  }

  async install(page: Page): Promise<void> {
    const session = this.options.signedIn ? sessionFor(this.me()) : null;
    await page.addInitScript(([key, value]) => {
      // A closed frame (the call tool) has no storage.
      if (window.top !== window) return;
      // Only on the first load of the test: a sign-out must stay signed out after a reload.
      if (window.sessionStorage.getItem('e2e.seeded') !== null) return;
      window.sessionStorage.setItem('e2e.seeded', '1');
      if (value) window.localStorage.setItem(key, value);
    }, [STORAGE_KEY, session ? JSON.stringify(session) : ''] as const);
    await page.route(`${SUPABASE_URL}/**`, (route, request) => this.answer(route, request));
    await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => this.realtime(socket));
  }

  private async answer(route: Route, request: Request): Promise<void> {
    const url = new URL(request.url());
    const method = request.method();
    const respond = (status: number, body: unknown, headers: Record<string, string> = {}) => route.fulfill({
      status, headers: { ...CORS, 'content-type': 'application/json', ...headers }, body: body === null || body === undefined ? '' : JSON.stringify(body),
    });
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    try {
      if (url.pathname.startsWith('/auth/v1/')) {
        const answer = this.auth(method, url, request);
        if (answer === undefined) throw new Error('unknown auth call');
        if ('redirect' in answer) return route.fulfill({ status: 302, headers: { location: answer.redirect } });
        return respond(answer.status, answer.body);
      }
      if (url.pathname.startsWith('/rest/v1/rpc/')) {
        const name = url.pathname.slice('/rest/v1/rpc/'.length);
        const args = (request.postDataJSON() ?? {}) as Row;
        this.calls.push({ name, args });
        const failure = this.failures.get(name)?.shift();
        if (failure) throw failure;
        const handler = RPC[name];
        if (!handler) throw new Error(`no fake for rpc ${name}`);
        const context: RpcContext = { db: this.db, me: this.db.me, now: this.db.nowIso };
        return respond(200, handler(context, args) ?? null);
      }
      if (url.pathname.startsWith('/rest/v1/')) {
        const table = url.pathname.slice('/rest/v1/'.length);
        const answer = handleRest(this.db, {
          method, table, params: url.searchParams, headers: request.headers(), body: request.postData() ? request.postDataJSON() : null,
        });
        return respond(answer.status, answer.body, answer.headers);
      }
      throw new Error('unknown path');
    } catch (error) {
      if (error instanceof PostgrestError || error instanceof RpcError) return respond(error.status, error.toJSON());
      const text = `${method} ${url.pathname}${url.search}: ${error instanceof Error ? error.message : String(error)}`;
      this.unhandled.push(text);
      return respond(501, { code: 'E2E', message: `The fake backend cannot answer ${text}`, details: null, hint: null });
    }
  }

  private auth(method: string, url: URL, request: Request): { status: number; body: unknown } | { redirect: string } | undefined {
    const path = url.pathname.slice('/auth/v1'.length);
    const signedIn = this.options.signedIn;
    if (method === 'GET' && path === '/authorize') {
      // Google's round trip: back to the app, refused or signed in.
      const back = url.searchParams.get('redirect_to') ?? '/';
      if (this.options.googleRefusal !== null) {
        return { redirect: `${back}#error=access_denied&error_code=signup_disabled&error_description=${encodeURIComponent(this.options.googleRefusal)}` };
      }
      const session = sessionFor(this.me());
      const expiresIn = session.expires_at - Math.floor(Date.parse(this.db.nowIso) / 1000);
      return { redirect: `${back}#access_token=${session.access_token}&expires_at=${session.expires_at}&expires_in=${expiresIn}&refresh_token=${session.refresh_token}&token_type=bearer&provider_token=google` };
    }
    if (method === 'GET' && path === '/user') return { status: 200, body: sessionFor(this.me()).user };
    if (method === 'POST' && path === '/logout') return { status: 204, body: null };
    if (method === 'POST' && path === '/token') return { status: 200, body: sessionFor(this.me()) };
    if (!signedIn && path.startsWith('/oauth')) return { status: 401, body: { code: 401, error_code: 'no_session', msg: 'not signed in' } };
    const consent = this.options.consent;
    if (consent && path === `/oauth/authorizations/${consent.authorizationId}` && method === 'GET') {
      return { status: 200, body: {
        authorization_id: consent.authorizationId, redirect_uri: consent.redirectUri, scope: 'openid email profile',
        client: { id: 'claude-e2e', name: consent.clientName, uri: consent.clientUri, logo_uri: '' }, user: { id: this.db.me, email: this.me().email },
      } };
    }
    if (consent && path === `/oauth/authorizations/${consent.authorizationId}/consent` && method === 'POST') {
      const action = (request.postDataJSON() as { action?: string } | null)?.action;
      return { status: 200, body: { redirect_url: action === 'approve' ? consent.approveUrl : consent.denyUrl } };
    }
    if (method === 'GET' && path === '/user/oauth/grants') return { status: 200, body: [] };
    return undefined;
  }

  /** The realtime socket: joins and heartbeats are acknowledged; no changes are pushed (writes refresh their own queries). */
  private realtime(socket: WebSocketRoute): void {
    socket.onMessage((message) => {
      if (typeof message !== 'string') return;
      const [joinRef, ref, topic, event, payload] = JSON.parse(message) as [string | null, string | null, string, string, Row];
      const reply = (response: Row) => socket.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]));
      if (event === 'phx_join') {
        const config = (payload.config ?? {}) as { postgres_changes?: Row[] };
        reply({ postgres_changes: (config.postgres_changes ?? []).map((binding, index) => ({ ...binding, id: index + 1 })) });
      } else if (event === 'heartbeat' || event === 'phx_leave') reply({});
    });
  }
}
