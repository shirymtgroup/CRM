// A refused sign-in (for example an e-mail address that is not on the allow-list) comes back from Supabase as
// error_description in the query string or in the hash of the address.

const PARAM = 'error_description';

export function readSignInError(location: Pick<Location, 'search' | 'hash'>): string | null {
  return new URLSearchParams(location.search).get(PARAM) ?? new URLSearchParams(location.hash.replace(/^#/, '')).get(PARAM);
}

// Read while the modules load: the Supabase client starts handling the address only after that.
const atLoad = readSignInError(window.location);

export function signInErrorAtLoad(): string | null {
  return atLoad;
}

/** Removes the error from the address bar, so a reload or a bookmark does not show it again. */
export function clearSignInErrorFromAddress(): void {
  window.history.replaceState(null, '', window.location.pathname);
}
