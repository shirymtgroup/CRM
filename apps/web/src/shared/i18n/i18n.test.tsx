import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { localDay } from '@/shared/lib/days.ts';
import { I18nProvider, useI18n } from './I18nProvider.tsx';
import { createFormat, localeOf, shortDay, useFormat } from './format.ts';
import { en } from './strings/en.ts';
import { he } from './strings/he.ts';
import { translate, type StringKey } from './translate.ts';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

describe('strings', () => {
  it('has the same keys in Hebrew and English', () => {
    expect(Object.keys(he).sort()).toEqual(Object.keys(en).sort());
  });

  it('has the same placeholders in both languages for every key', () => {
    const keys = Object.keys(en) as StringKey[];
    const different = keys.filter((key) => placeholders(en[key]).join() !== placeholders(he[key]).join());
    expect(different).toEqual([]);
  });

  it('has no empty text', () => {
    expect([...Object.values(en), ...Object.values(he)].filter((text) => text.trim() === '')).toEqual([]);
  });
});

describe('translate', () => {
  it('fills the placeholders', () => {
    expect(translate('en', 'nav.countLabel', { count: 3 })).toBe('3 waiting');
    expect(translate('he', 'nav.countLabel', { count: 3 })).toBe('3 ממתינים');
  });

  it('uses the singular form for a count of one, where a string has one', () => {
    expect(translate('en', 'flow.daysHere', { count: 1 })).toBe('1 day here');
    expect(translate('en', 'flow.daysHere', { count: '1' })).toBe('1 day here');
    expect(translate('en', 'flow.daysHere', { count: 2 })).toBe('2 days here');
    expect(translate('en', 'flow.daysHere', { count: 0 })).toBe('0 days here');
    expect(translate('he', 'flow.daysHere', { count: 1 })).toBe('יום אחד בשלב');
    expect(translate('en', 'companies.board.caption', { count: 1, group: 'Quote' })).toBe('Quote: 1 company');
    expect(translate('en', 'nav.countLabel', { count: 1 })).toBe('1 waiting');
  });

  it('fails loudly on a missing value or an unknown key', () => {
    expect(() => translate('en', 'nav.countLabel')).toThrow('Missing value for {count}');
    expect(() => translate('en', 'no.such.key' as StringKey)).toThrow('Missing en translation for "no.such.key"');
  });
});

function LanguageProbe() {
  const { language, setLanguage, t, dir } = useI18n();
  return <button type="button" onClick={() => setLanguage(language === 'he' ? 'en' : 'he')}>{`${language} ${dir} ${t('common.save')}`}</button>;
}

describe('I18nProvider', () => {
  it('starts in Hebrew, right to left, and marks the document', () => {
    render(<I18nProvider><LanguageProbe /></I18nProvider>);
    expect(screen.getByRole('button')).toHaveTextContent('he rtl שמירה');
    expect(document.documentElement).toHaveAttribute('lang', 'he');
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
  });

  it('switches language, flips the direction and remembers the choice', async () => {
    render(<I18nProvider><LanguageProbe /></I18nProvider>);
    await userEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button')).toHaveTextContent('en ltr Save');
    expect(document.documentElement).toHaveAttribute('dir', 'ltr');
    expect(window.localStorage.getItem('ymt.language')).toBe('en');
  });

  it('reads the remembered language, and ignores a value it does not know', () => {
    window.localStorage.setItem('ymt.language', 'en');
    const first = render(<I18nProvider><LanguageProbe /></I18nProvider>);
    expect(screen.getByRole('button')).toHaveTextContent('en ltr');
    first.unmount();
    window.localStorage.setItem('ymt.language', 'fr');
    render(<I18nProvider><LanguageProbe /></I18nProvider>);
    expect(screen.getByRole('button')).toHaveTextContent('he rtl');
  });

  it('neither reads nor writes the browser store when persist is off', async () => {
    window.localStorage.setItem('ymt.language', 'en');
    render(<I18nProvider persist={false}><LanguageProbe /></I18nProvider>);
    expect(screen.getByRole('button')).toHaveTextContent('he rtl');
    await userEvent.click(screen.getByRole('button'));
    expect(window.localStorage.getItem('ymt.language')).toBe('en');
  });

  it('refuses to work outside the provider', () => {
    expect(() => renderHook(() => useI18n())).toThrow('useI18n must be used inside I18nProvider');
  });
});

describe('format', () => {
  const format = createFormat('en-GB');

  it('shows a dash for empty values', () => {
    expect([format.date(null), format.dateTime(undefined), format.usd(null), format.number(undefined)]).toEqual(['—', '—', '—', '—']);
  });

  it('formats dates, times, money and numbers', () => {
    expect(format.date('2026-12-09T10:00:00')).toBe('09/12/2026');
    expect(format.longDate('2026-12-09T10:00:00')).toBe('Wednesday 9 December');
    expect(format.time('2026-12-09T07:05:00')).toBe('07:05');
    expect(format.dateTime('2026-12-09T07:05:00')).toContain('9 Dec 2026');
    expect(format.usd(1234567.8)).toBe('US$1,234,568');
    expect(format.number(1234567)).toBe('1,234,567');
  });

  it('gives the short day of DESIGN.md, with the year only when it is not this year', () => {
    expect(shortDay('2026-12-06', 'he', '2026')).toBe('6.12');
    expect(shortDay('2026-12-06', 'en', '2026')).toBe('6 Dec');
    expect(shortDay('2020-01-05', 'he', '2026')).toBe('5.1.20');
    expect(shortDay('2020-01-05', 'en', '2026')).toBe('5 Jan 2020');
  });

  it('gives the local day of a moment', () => {
    expect(localDay(new Date(2026, 11, 6, 23, 30))).toBe('2026-12-06');
    expect(localDay(new Date(2027, 0, 1, 0, 5))).toBe('2027-01-01');
  });

  it('describes a time relative to now in minutes, hours or days', () => {
    const fromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);
    expect(format.relative(fromNow(-5))).toBe('5 minutes ago');
    expect(format.relative(fromNow(180))).toBe('in 3 hours');
    expect(format.relative(fromNow(-2 * 24 * 60))).toBe('2 days ago');
  });

  it('follows the active language', () => {
    expect(localeOf('he')).toBe('he-IL');
    const { result } = renderHook(() => ({ format: useFormat(), i18n: useI18n() }), {
      wrapper: ({ children }) => <I18nProvider persist={false}>{children}</I18nProvider>,
    });
    expect(result.current.format.number(1234.5)).toBe(new Intl.NumberFormat('he-IL').format(1234.5));
    act(() => result.current.i18n.setLanguage('en'));
    expect(result.current.format.date('2026-12-09T10:00:00')).toBe('09/12/2026');
  });
});
