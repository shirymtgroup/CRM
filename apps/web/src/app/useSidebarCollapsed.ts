// Whether the person has collapsed the wide sidebar to its icon rail. Remembered in this browser.

import { useCallback, useState } from 'react';

const STORAGE_KEY = 'ymt.sidebar';

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'collapsed';
  } catch {
    // Reading window.localStorage itself throws where the browser refuses storage.
    return false;
  }
}

export function useSidebarCollapsed(): [collapsed: boolean, toggle: () => void] {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = useCallback(() => {
    setCollapsed((was) => {
      const next = !was;
      try {
        if (next) window.localStorage.setItem(STORAGE_KEY, 'collapsed');
        else window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Not remembered; the sidebar still changes for this visit.
      }
      return next;
    });
  }, []);
  return [collapsed, toggle];
}
