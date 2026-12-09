import { act, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestQueryClient } from '@/test/TestProviders.tsx';
import { renderWithProviders } from '@/test/render.tsx';
import { AuthProvider, useAuth, useProfile } from './AuthProvider.tsx';
import * as api from './api.ts';
import { SignInPage } from './pages/SignInPage.tsx';
import * as signInError from './signInError.ts';

vi.mock('./api.ts');
vi.mock('./signInError.ts');

const SHIR = { id: 'u1', email: 'shir@example.com', display_name: 'Shir' };
type SessionListener = Parameters<typeof api.onSessionChange>[0];
type Session = Parameters<SessionListener>[0];
const sessionOf = (userId: string) => ({ user: { id: userId } }) as Session;

let tellSession: SessionListener;
const stopListening = vi.fn();

beforeEach(() => {
  vi.mocked(api.onSessionChange).mockImplementation((listener) => {
    tellSession = listener;
    return stopListening;
  });
  vi.mocked(signInError.signInErrorAtLoad).mockReturnValue(null);
});

function Probe() {
  const { status, profile, signInError: error, signOut } = useAuth();
  return (
    <>
      <p>Status: {status}</p>
      <p>Name: {profile?.display_name ?? 'nobody'}</p>
      <p>Error: {error ?? 'none'}</p>
      <button type="button" onClick={() => { void signOut(); }}>Leave</button>
    </>
  );
}

function renderAuth(queryClient = createTestQueryClient()) {
  return { queryClient, ...renderWithProviders(<AuthProvider><Probe /></AuthProvider>, { queryClient }) };
}

describe('AuthProvider', () => {
  it('is loading until the stored session has been read, then signed out without one', () => {
    renderAuth();
    expect(screen.getByText('Status: loading')).toBeInTheDocument();
    act(() => tellSession(null));
    expect(screen.getByText('Status: signedOut')).toBeInTheDocument();
    expect(screen.getByText('Error: none')).toBeInTheDocument();
  });

  it("is signed in once the person's profile has loaded", async () => {
    vi.mocked(api.fetchProfile).mockResolvedValue(SHIR);
    renderAuth();
    act(() => tellSession(sessionOf('u1')));
    expect(screen.getByText('Status: loading')).toBeInTheDocument();
    expect(await screen.findByText('Status: signedIn')).toBeInTheDocument();
    expect(screen.getByText('Name: Shir')).toBeInTheDocument();
    expect(api.fetchProfile).toHaveBeenCalledWith('u1');
  });

  it('shows why Google sign-in was refused, and cleans the address', () => {
    vi.mocked(signInError.signInErrorAtLoad).mockReturnValue('Signups not allowed for this instance');
    renderAuth();
    act(() => tellSession(null));
    expect(screen.getByText('Error: Sign-in failed: Signups not allowed for this instance')).toBeInTheDocument();
    expect(signInError.clearSignInErrorFromAddress).toHaveBeenCalled();
  });

  it('keeps an account without a profile out, and says it is not on the list', async () => {
    vi.mocked(api.fetchProfile).mockResolvedValue(null);
    renderAuth();
    act(() => tellSession(sessionOf('stranger')));
    expect(await screen.findByText('Error: This Google account is not on the YMT list.')).toBeInTheDocument();
    expect(screen.getByText('Status: signedOut')).toBeInTheDocument();
  });

  it('stays signed out when the profile cannot be read', async () => {
    vi.mocked(api.fetchProfile).mockRejectedValue(new Error('permission denied for table profiles'));
    renderAuth();
    act(() => tellSession(sessionOf('u1')));
    expect(await screen.findByText('Error: Sign-in failed: permission denied for table profiles')).toBeInTheDocument();
    expect(screen.getByText('Status: signedOut')).toBeInTheDocument();
  });

  it('signs out and empties the cache, so no CRM data outlives the session', async () => {
    vi.mocked(api.fetchProfile).mockResolvedValue(SHIR);
    vi.mocked(api.signOut).mockResolvedValue();
    const { queryClient } = renderAuth();
    act(() => tellSession(sessionOf('u1')));
    await screen.findByText('Status: signedIn');
    queryClient.setQueryData(['companies', 'list'], [{ name: 'Negev' }]);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(api.signOut).toHaveBeenCalledOnce();
    await waitFor(() => expect(queryClient.getQueryData(['companies', 'list'])).toBeUndefined());
  });

  it('stops listening when it goes away', () => {
    renderAuth().unmount();
    expect(stopListening).toHaveBeenCalled();
  });

  it('refuses to work outside the provider, and useProfile needs a signed-in person', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => useAuth())).toThrow('useAuth must be used inside AuthProvider');
    expect(() => renderWithProviders(<AuthProvider><ProfileProbe /></AuthProvider>)).toThrow('useProfile needs a signed-in person');
    vi.restoreAllMocks();
  });
});

function ProfileProbe() {
  return <p>{useProfile().display_name}</p>;
}

describe('SignInPage', () => {
  function renderSignIn(language: 'he' | 'en' = 'en') {
    renderWithProviders(<AuthProvider><SignInPage /></AuthProvider>, { language });
    act(() => tellSession(null));
  }

  it('offers one way in: Google', async () => {
    vi.mocked(api.signInWithGoogle).mockResolvedValue();
    renderSignIn();
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['עברית', 'Sign in with Google']);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    expect(api.signInWithGoogle).toHaveBeenCalledOnce();
    expect(document.title).toBe('Sign in with Google · YMT Group');
  });

  it('is in Hebrew by wording and offers English', async () => {
    renderSignIn('he');
    expect(screen.getByRole('button', { name: 'כניסה עם Google' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'English' }));
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
  });

  it('shows a refused sign-in, and a failure to reach Google', async () => {
    vi.mocked(signInError.signInErrorAtLoad).mockReturnValue('Signups not allowed for this instance');
    vi.mocked(api.signInWithGoogle).mockRejectedValue(new Error('Unsupported provider'));
    renderSignIn();
    expect(screen.getByText('Sign-in failed: Signups not allowed for this instance')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    expect(await screen.findByText('Unsupported provider')).toBeInTheDocument();
  });
});
