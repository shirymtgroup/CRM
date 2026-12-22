// Who is signed in. Sign-in is by Google only; the person's name comes from their row in `profiles`.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '@/shared/i18n/index.ts';
import { fetchProfile, onSessionChange, signInWithGoogle, signOut as endSession, type Profile, type Session } from './api.ts';
import { clearSignInErrorFromAddress, signInErrorAtLoad } from './signInError.ts';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

export interface Auth {
  status: AuthStatus;
  session: Session | null;
  profile: Profile | null;
  /** Why the last sign-in did not succeed, ready to show. */
  signInError: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<Auth | null>(null);

const myProfileQuery = (userId: string | undefined) => queryOptions({ queryKey: ['profiles', 'me', userId], queryFn: () => fetchProfile(userId ?? '') });

export function AuthProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  // undefined: the stored session has not been read yet.
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const refusal = signInErrorAtLoad();

  useEffect(() => onSessionChange(setSession), []);
  useEffect(() => {
    if (refusal !== null) clearSignInErrorFromAddress();
  }, [refusal]);

  const userId = session?.user.id;
  const profileQuery = useQuery({
    ...myProfileQuery(userId),
    enabled: userId !== undefined,
    staleTime: Infinity,
  });

  const signOut = useCallback(async () => {
    await endSession();
    // The cache holds CRM data: nothing of it may outlive the session.
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<Auth>(() => {
    const base = { session: session ?? null, profile: null, signInError: null, signIn: signInWithGoogle, signOut };
    if (session === undefined) return { ...base, status: 'loading' };
    if (session === null) return { ...base, status: 'signedOut', signInError: refusal ? t('auth.signInFailed', { reason: refusal }) : null };
    if (profileQuery.error) return { ...base, status: 'signedOut', signInError: t('auth.signInFailed', { reason: profileQuery.error.message }) };
    if (profileQuery.data === undefined) return { ...base, status: 'loading' };
    if (profileQuery.data === null) return { ...base, status: 'signedOut', signInError: t('auth.notListed') };
    return { ...base, status: 'signedIn', profile: profileQuery.data };
  }, [session, refusal, profileQuery.data, profileQuery.error, signOut, t]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

/** The signed-in person. Only for screens behind the sign-in gate. */
export function useProfile(): Profile {
  const { profile } = useAuth();
  if (!profile) throw new Error('useProfile needs a signed-in person');
  return profile;
}
