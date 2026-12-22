import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Something that is open while the address says `?<key>=1`, such as a page's "new" form. A link (the quick search's
 * "New task") then opens it also when the page is already on the screen, and going back closes it.
 * Closing also removes the `details` that came along in the address.
 */
export function useAddressSwitch(key: string, details: readonly string[] = []): [on: boolean, set: (on: boolean) => void] {
  const [params, setParams] = useSearchParams();
  const extra = details.join(' ');
  const set = useCallback((on: boolean) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (on) next.set(key, '1');
      else for (const name of [key, ...extra.split(' ')]) next.delete(name);
      return next;
    }, { replace: true });
  }, [setParams, key, extra]);
  return [params.get(key) === '1', set];
}
