// Language (Hebrew RTL / English LTR) context. It owns <html lang dir>, so exactly one is mounted.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LANGUAGES, type Language } from '@ymt/domain';
import { readStored, writeStored } from '@/shared/lib/storage.ts';
import { DEFAULT_LANGUAGE, directionOf, translate, type Direction, type Translate } from './translate.ts';

const STORAGE_KEY = 'ymt.language';

export interface I18n {
  language: Language;
  setLanguage: (next: Language) => void;
  t: Translate;
  dir: Direction;
}

const I18nContext = createContext<I18n | null>(null);

function isLanguage(value: string | null): value is Language {
  return LANGUAGES.some((language) => language === value);
}

function readStoredLanguage(fallback: Language): Language {
  const stored = readStored(STORAGE_KEY);
  return isLanguage(stored) ? stored : fallback;
}

interface I18nProviderProps {
  children: ReactNode;
  initialLanguage?: Language;
  /** false: the choice is neither read from nor written to the browser (Storybook, tests). */
  persist?: boolean;
}

export function I18nProvider({ children, initialLanguage = DEFAULT_LANGUAGE, persist = true }: I18nProviderProps) {
  const [language, setLanguage] = useState<Language>(() => (persist ? readStoredLanguage(initialLanguage) : initialLanguage));

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = directionOf(language);
    if (persist) writeStored(STORAGE_KEY, language);
  }, [language, persist]);

  const t = useCallback<Translate>((key, params) => translate(language, key, params), [language]);
  const value = useMemo<I18n>(() => ({ language, setLanguage, t, dir: directionOf(language) }), [language, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n must be used inside I18nProvider');
  return context;
}
