// What the board remembers per browser: the grouping, the sort, which groups are collapsed and "hide closed".
// Kept in localStorage; a stored value the board does not know is ignored.

import { useCallback, useState } from 'react';
import { GROUP_BYS, SORT_KEYS, type BoardSort, type GroupBy } from './model.ts';

export const PREFS_KEY = 'ymt.companies.board';

export interface BoardPrefs {
  groupBy: GroupBy;
  sort: BoardSort;
  /** Collapsed groups as "groupBy:key", so each grouping keeps its own. */
  collapsed: string[];
  hideClosed: boolean;
}

export const DEFAULT_PREFS: BoardPrefs = { groupBy: 'status', sort: { key: 'name', direction: 'asc' }, collapsed: [], hideClosed: false };

export const collapsedId = (groupBy: GroupBy, key: string) => `${groupBy}:${key}`;

/** The stored preferences, each one checked; the default for anything missing or unknown. */
export function readPrefs(storage?: Pick<Storage, 'getItem'>): BoardPrefs {
  let stored: unknown;
  try {
    // Reading window.localStorage itself throws where the browser refuses storage.
    stored = JSON.parse((storage ?? window.localStorage).getItem(PREFS_KEY) ?? 'null');
  } catch {
    return DEFAULT_PREFS;
  }
  if (typeof stored !== 'object' || stored === null) return DEFAULT_PREFS;
  const value = stored as Record<string, unknown>;
  const sort = (typeof value.sort === 'object' && value.sort !== null ? value.sort : {}) as Record<string, unknown>;
  const sortKey = SORT_KEYS.find((key) => key === sort.key);
  return {
    groupBy: GROUP_BYS.find((key) => key === value.groupBy) ?? DEFAULT_PREFS.groupBy,
    sort: sortKey === undefined ? DEFAULT_PREFS.sort : { key: sortKey, direction: sort.direction === 'desc' ? 'desc' : 'asc' },
    collapsed: Array.isArray(value.collapsed) ? value.collapsed.filter((item): item is string => typeof item === 'string') : [],
    hideClosed: value.hideClosed === true,
  };
}

export function useBoardPrefs(): [BoardPrefs, (change: (previous: BoardPrefs) => Partial<BoardPrefs>) => void] {
  const [prefs, setPrefs] = useState(() => readPrefs());
  const update = useCallback((change: (previous: BoardPrefs) => Partial<BoardPrefs>) => {
    setPrefs((previous) => {
      const next = { ...previous, ...change(previous) };
      try {
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // A browser that refuses storage still gets a working board; it only forgets.
      }
      return next;
    });
  }, []);
  return [prefs, update];
}
