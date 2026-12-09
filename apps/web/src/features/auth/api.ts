// Every call to Supabase Auth and to the signed-in person's profile row.

import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/shared/supabase/client.ts';
import { throwIfError, unwrap } from '@/shared/supabase/index.ts';

export type { Session };

export interface Profile {
  id: string;
  email: string;
  display_name: string;
}

/** Calls the listener with the stored session right away, then on every sign-in, sign-out and token refresh. */
export function onSessionChange(listener: (session: Session | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => listener(session));
  return () => data.subscription.unsubscribe();
}

/** Sends the browser to Google; it comes back to this address signed in, or with error_description in the URL. */
export async function signInWithGoogle(): Promise<void> {
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
  throwIfError(error);
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  throwIfError(error);
}

/** The allow-list row of a signed-in person, or null when the account has none. */
export async function fetchProfile(userId: string): Promise<Profile | null> {
  return unwrap(await supabase.from('profiles').select('id, email, display_name').eq('id', userId).maybeSingle());
}
