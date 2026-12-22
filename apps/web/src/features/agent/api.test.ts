import { describe, expect, it } from 'vitest';
import { runQuery } from '@/test/fakeQuery.ts';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { consentQuery, decideConsent, grantsQuery, revokeGrant } from './api.ts';

const { oauth } = fakeSupabase.auth;
const CLIENT = { id: 'c1', name: 'Claude', uri: 'https://claude.ai', logo_uri: '' };

describe('consentQuery', () => {
  it('asks the person about a client they have not approved yet', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({
      data: { authorization_id: 'a1', client: CLIENT, redirect_uri: 'https://claude.ai/cb', scope: 'email', user: { email: 'dana@example.com' } }, error: null,
    });
    await expect(runQuery(consentQuery('a1'))).resolves.toEqual({
      kind: 'ask', authorizationId: 'a1', client: CLIENT, redirectUri: 'https://claude.ai/cb', scope: 'email', email: 'dana@example.com',
    });
    expect(oauth.getAuthorizationDetails).toHaveBeenCalledWith('a1');
  });

  it('goes straight back for a client approved before', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/cb?code=1' }, error: null });
    await expect(runQuery(consentQuery('a1'))).resolves.toEqual({ kind: 'done', redirectUrl: 'https://claude.ai/cb?code=1' });
  });

  it('throws what Supabase reports, or that it gave no answer', async () => {
    oauth.getAuthorizationDetails.mockResolvedValueOnce({ data: null, error: { message: 'authorization expired' } }).mockResolvedValueOnce({ data: null, error: null });
    await expect(runQuery(consentQuery('a1'))).rejects.toThrow('authorization expired');
    await expect(runQuery(consentQuery('a1'))).rejects.toThrow('Supabase Auth gave no answer');
  });
});

describe('decideConsent', () => {
  it('approves or denies, and gives the address to go back to without leaving the page itself', async () => {
    oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/cb?code=1' }, error: null });
    oauth.denyAuthorization.mockResolvedValue({ data: { redirect_url: 'https://claude.ai/cb?error=access_denied' }, error: null });
    await expect(decideConsent('a1', true)).resolves.toBe('https://claude.ai/cb?code=1');
    await expect(decideConsent('a1', false)).resolves.toBe('https://claude.ai/cb?error=access_denied');
    expect(oauth.approveAuthorization).toHaveBeenCalledWith('a1', { skipBrowserRedirect: true });
    expect(oauth.denyAuthorization).toHaveBeenCalledWith('a1', { skipBrowserRedirect: true });
  });
});

describe('grants', () => {
  it('lists them and takes one away', async () => {
    const grant = { client: CLIENT, scopes: ['email'], granted_at: '2026-12-01T00:00:00Z' };
    oauth.listGrants.mockResolvedValue({ data: [grant], error: null });
    await expect(runQuery(grantsQuery())).resolves.toEqual([grant]);
    oauth.revokeGrant.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'not found' } });
    await expect(revokeGrant('c1')).resolves.toBeUndefined();
    expect(oauth.revokeGrant).toHaveBeenCalledWith({ clientId: 'c1' });
    await expect(revokeGrant('c1')).rejects.toThrow('not found');
  });
});
