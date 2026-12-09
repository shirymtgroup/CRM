import { describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '@/test/fakeSupabase.ts';
import { fetchProfile, onSessionChange, signInWithGoogle, signOut } from './api.ts';
import { readSignInError } from './signInError.ts';

describe('signInWithGoogle', () => {
  it('asks for Google and for a return to this address', async () => {
    fakeSupabase.auth.signInWithOAuth.mockResolvedValue({ data: {}, error: null });
    await signInWithGoogle();
    expect(fakeSupabase.auth.signInWithOAuth).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: window.location.origin } });
  });

  it('throws what Supabase reports', async () => {
    fakeSupabase.auth.signInWithOAuth.mockResolvedValue({ data: {}, error: { message: 'Unsupported provider' } });
    await expect(signInWithGoogle()).rejects.toThrow('Unsupported provider');
  });
});

describe('signOut', () => {
  it('ends the session, or throws what Supabase reports', async () => {
    fakeSupabase.auth.signOut.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'Network error' } });
    await expect(signOut()).resolves.toBeUndefined();
    await expect(signOut()).rejects.toThrow('Network error');
  });
});

describe('onSessionChange', () => {
  it('passes on each session and stops when told to', () => {
    const unsubscribe = vi.fn();
    fakeSupabase.auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });
    const listener = vi.fn();
    const stop = onSessionChange(listener);
    const relay = fakeSupabase.auth.onAuthStateChange.mock.calls[0]?.[0] as (event: string, session: unknown) => void;
    relay('INITIAL_SESSION', null);
    relay('SIGNED_IN', { user: { id: 'u1' } });
    expect(listener.mock.calls).toEqual([[null], [{ user: { id: 'u1' } }]]);
    stop();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});

describe('fetchProfile', () => {
  function answerWith(answer: unknown) {
    const query = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.maybeSingle.mockResolvedValue(answer);
    fakeSupabase.from.mockReturnValue(query);
    return query;
  }

  it("reads the person's own row", async () => {
    const profile = { id: 'u1', email: 'shir@example.com', display_name: 'Shir' };
    const query = answerWith({ data: profile, error: null });
    await expect(fetchProfile('u1')).resolves.toEqual(profile);
    expect(fakeSupabase.from).toHaveBeenCalledWith('profiles');
    expect(query.select).toHaveBeenCalledWith('id, email, display_name');
    expect(query.eq).toHaveBeenCalledWith('id', 'u1');
  });

  it('is null without a row, and throws on an error', async () => {
    answerWith({ data: null, error: null });
    await expect(fetchProfile('u1')).resolves.toBeNull();
    answerWith({ data: null, error: { message: 'permission denied for table profiles' } });
    await expect(fetchProfile('u1')).rejects.toThrow('permission denied for table profiles');
  });
});

describe('readSignInError', () => {
  it('finds the reason in the query string or in the hash', () => {
    expect(readSignInError({ search: '?error=access_denied&error_description=Signups+not+allowed+for+this+instance', hash: '' }))
      .toBe('Signups not allowed for this instance');
    expect(readSignInError({ search: '', hash: '#error=server_error&error_description=Database%20error%20saving%20new%20user' }))
      .toBe('Database error saving new user');
  });

  it('is null on an ordinary address', () => {
    expect(readSignInError({ search: '?tab=contacts', hash: '#main' })).toBeNull();
  });
});
