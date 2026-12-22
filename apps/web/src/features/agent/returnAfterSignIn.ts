// The consent page is reached from outside (an MCP client sends the browser there). A signed-out person signs in with
// Google, which comes back to the app's front page; this brings them back to the consent page they came for.

import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { readStored, writeStored } from '@/shared/lib/storage.ts';

export const CONSENT_PATH = '/oauth/consent';
const KEY = 'ymt.returnAfterSignIn';

/** The address a signed-out visitor should get back to after signing in, or null. Only the consent page qualifies. */
export function returnTarget(pathname: string, search: string): string | null {
  return pathname === CONSENT_PATH && new URLSearchParams(search).has('authorization_id') ? `${pathname}${search}` : null;
}

/** Call it in the sign-in gate with the current status. */
export function useReturnAfterSignIn(status: 'loading' | 'signedOut' | 'signedIn'): void {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (status === 'signedOut') {
      const target = returnTarget(pathname, search);
      if (target) writeStored(KEY, target, 'session');
      return;
    }
    if (status !== 'signedIn') return;
    const saved = readStored(KEY, 'session');
    if (saved === null) return;
    writeStored(KEY, null, 'session');
    if (saved !== `${pathname}${search}` && saved.startsWith(`${CONSENT_PATH}?`)) void navigate(saved, { replace: true });
  }, [status, pathname, search, navigate]);
}
