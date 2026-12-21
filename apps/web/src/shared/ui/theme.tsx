// Theme preference: "system" | "light" | "dark". The resolved theme is written to html[data-theme], and the
// browser's own bars take the colour of the app's surface.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMediaQuery } from './hooks.ts';

const STORAGE_KEY = 'ymt.theme';
/** --surface of each theme (tokens.css). */
const BAR_COLORS = { light: '#FFFFFF', dark: '#0F1622' } as const;
const DARK_QUERY = '(prefers-color-scheme: dark)';
export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = 'light' | 'dark';

export interface Theme {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  choose: (next: ThemePreference) => void;
  preferences: readonly ThemePreference[];
}

const ThemeContext = createContext<Theme | null>(null);

function readPreference(): ThemePreference {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  return THEME_PREFERENCES.find((preference) => preference === stored) ?? 'system';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(readPreference);
  const systemDark = useMediaQuery(DARK_QUERY);
  const resolved: ResolvedTheme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolved);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLORS[resolved]);
  }, [resolved]);

  const choose = useCallback((next: ThemePreference) => {
    if (next === 'system') window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, next);
    setPreference(next);
  }, []);

  const value = useMemo<Theme>(() => ({ preference, resolved, choose, preferences: THEME_PREFERENCES }), [preference, resolved, choose]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside ThemeProvider');
  return context;
}
