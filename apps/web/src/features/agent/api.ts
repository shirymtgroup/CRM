// Agent access: the consent step of the OAuth sign-in a person's own Claude goes through, the clients the person has
// approved, and the address of the CRM's MCP server. Supabase Auth is the OAuth server; docs/AGENT_ACCESS.md.

import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/shared/supabase/client.ts';
import { throwIfError } from '@/shared/supabase/index.ts';

export interface AgentClient {
  id: string;
  name: string;
  uri: string;
  logo_uri: string;
}

/** What the consent page shows, or where to go when the person approved this client before. */
export type ConsentRequest =
  | { kind: 'ask'; authorizationId: string; client: AgentClient; redirectUri: string; scope: string; email: string }
  | { kind: 'done'; redirectUrl: string };

export interface AgentGrant {
  client: AgentClient;
  scopes: string[];
  granted_at: string;
}

/** The address MCP clients connect to: the `mcp` Supabase function of this project. */
export function mcpServerUrl(): string {
  return `${String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')}/functions/v1/mcp`;
}

/** The OAuth client IDs Claude signs in with, registered by hand in Supabase (dynamic registration is off): one for the
 *  Claude apps, one for Claude Code. Public identifiers, set at build time; null when not set up. */
export interface AgentClientIds {
  apps: string | null;
  code: string | null;
}

/** The port Claude Code listens on for the sign-in's return; its client's redirect URI is http://localhost:<port>/callback. */
export const CLAUDE_CODE_CALLBACK_PORT = 8976;

export function agentClientIds(): AgentClientIds {
  const read = (value: string | undefined) => value?.trim() || null;
  return { apps: read(import.meta.env.VITE_AGENT_CLIENT_ID), code: read(import.meta.env.VITE_AGENT_CODE_CLIENT_ID) };
}

/** The one command that adds the CRM to Claude Code. */
export function claudeCodeCommand(clientId: string, address: string): string {
  return `claude mcp add --transport http --client-id ${clientId} --callback-port ${String(CLAUDE_CODE_CALLBACK_PORT)} ymt-crm ${address}`;
}

function dataOf<Data>(result: { data: Data | null; error: { message: string; code?: string } | null }): Data {
  throwIfError(result.error);
  if (result.data === null) throw new Error('Supabase Auth gave no answer');
  return result.data;
}

export function consentQuery(authorizationId: string) {
  return queryOptions({
    queryKey: ['oauth', 'authorization', authorizationId],
    queryFn: async (): Promise<ConsentRequest> => {
      const data = dataOf(await supabase.auth.oauth.getAuthorizationDetails(authorizationId));
      if (!('authorization_id' in data)) return { kind: 'done', redirectUrl: data.redirect_url };
      return { kind: 'ask', authorizationId: data.authorization_id, client: data.client, redirectUri: data.redirect_uri, scope: data.scope, email: data.user.email };
    },
    // An authorization is used once: never refetch it behind the person's back.
    staleTime: Infinity,
    retry: false,
  });
}

/** Approves or denies; returns the address to send the browser back to the client (with a code, or access_denied). */
export async function decideConsent(authorizationId: string, approve: boolean): Promise<string> {
  const answer = approve
    ? await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
    : await supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
  return dataOf(answer).redirect_url;
}

export function grantsQuery() {
  return queryOptions({
    queryKey: ['oauth', 'grants'],
    queryFn: async (): Promise<AgentGrant[]> => dataOf(await supabase.auth.oauth.listGrants()),
  });
}

/** Takes the client's access away: its tokens stop working and it has to ask again. */
export async function revokeGrant(clientId: string): Promise<void> {
  const { error } = await supabase.auth.oauth.revokeGrant({ clientId });
  throwIfError(error);
}
