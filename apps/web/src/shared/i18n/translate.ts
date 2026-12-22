import type { Language } from '@ymt/domain';
import { en, type StringKey } from './strings/en.ts';
import { he } from './strings/he.ts';

export type { StringKey };
export type TranslateParams = Record<string, string | number>;
export type Translate = (key: StringKey, params?: TranslateParams) => string;
export type Direction = 'rtl' | 'ltr';

export const STRINGS: Record<Language, Record<StringKey, string>> = { he, en };
export const DEFAULT_LANGUAGE: Language = 'he';

export function directionOf(language: Language): Direction {
  return language === 'he' ? 'rtl' : 'ltr';
}

/** The key to use: with a `count` of exactly 1 (the number, or already written as text), its `.one` form when there is one ("1 day", not "1 days"). */
function countedKey(language: Language, key: StringKey, params: TranslateParams): string {
  const singular = `${key}.one`;
  return String(params.count) === '1' && singular in STRINGS[language] ? singular : key;
}

export function translate(language: Language, key: StringKey, params: TranslateParams = {}): string {
  // Keys are checked by the compiler; this guards keys built at run time from data.
  const template: string | undefined = STRINGS[language][countedKey(language, key, params) as StringKey];
  if (template === undefined) throw new Error(`Missing ${language} translation for "${key}"`);
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`Missing value for {${name}} in "${key}"`);
    return String(value);
  });
}
