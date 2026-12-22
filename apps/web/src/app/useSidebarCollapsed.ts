// Whether the person has collapsed the wide sidebar to its icon rail. Remembered in this browser.

import { useCallback, useState } from 'react';
import { readStored, writeStored } from '@/shared/lib/storage.ts';

const STORAGE_KEY = 'ymt.sidebar';

const readCollapsed = (): boolean => readStored(STORAGE_KEY) === 'collapsed';

export function useSidebarCollapsed(): [collapsed: boolean, toggle: () => void] {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = useCallback(() => {
    setCollapsed((was) => {
      const next = !was;
      writeStored(STORAGE_KEY, next ? 'collapsed' : null);
      return next;
    });
  }, []);
  return [collapsed, toggle];
}
