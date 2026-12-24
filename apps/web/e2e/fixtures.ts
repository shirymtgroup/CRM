// The test fixture every spec uses: a page wired to a fresh fake backend (fake/seed.ts), the browser clock fixed at
// the scenario's NOW, the language and theme chosen per test, and a check after each test that the page logged no
// error or warning, broke no Content-Security-Policy rule and made no request the fake could not answer.

import { test as base, expect, type Page } from '@playwright/test';
import { FakeBackend, type BackendOptions } from './fake/install.ts';
import type { Seed } from './fake/db.ts';
import { NOW, scenario } from './fake/seed.ts';

export interface E2eOptions {
  language: 'en' | 'he';
  theme: 'light' | 'dark';
  backendOptions: BackendOptions;
  /** Changes the scenario before the backend starts (wrapped: a bare function would be read as a fixture). */
  seed: { change?: (seed: Seed) => void };
  /** Console messages a test expects (for example a refused request it provokes). */
  allowConsole: RegExp[];
}

/** Messages the browser itself logs for an answer the test asked for (a refused RPC is a 4xx). */
const ALWAYS_ALLOWED = [/Failed to load resource: the server responded with a status of 4\d\d/];

export const test = base.extend<E2eOptions & { backend: FakeBackend }>({
  language: ['en', { option: true }],
  theme: ['light', { option: true }],
  backendOptions: [{}, { option: true }],
  seed: [{}, { option: true }],
  allowConsole: [[], { option: true }],
  backend: [async ({ page, language, theme, backendOptions, seed }, use) => {
    const data = scenario();
    seed.change?.(data);
    const backend = new FakeBackend(data, backendOptions);
    await page.clock.setFixedTime(new Date(NOW));
    await page.addInitScript(([lang, colour]) => {
      // The call tool's closed frame has no storage, and its policy is its own.
      if (window.top !== window) return;
      if (window.sessionStorage.getItem('e2e.prefs') === null) {
        window.sessionStorage.setItem('e2e.prefs', '1');
        window.localStorage.setItem('ymt.language', lang);
        window.localStorage.setItem('ymt.theme', colour);
      }
      const violations: string[] = [];
      (window as unknown as { __cspViolations: string[] }).__cspViolations = violations;
      document.addEventListener('securitypolicyviolation', (event) => violations.push(`${event.violatedDirective} ${event.blockedURI}`));
    }, [language, theme] as const);
    await backend.install(page);
    await use(backend);
    expect(backend.unhandled, 'requests the fake backend could not answer').toEqual([]);
  }, { auto: true }],
  page: async ({ page, allowConsole }, use) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() !== 'error' && message.type() !== 'warning') return;
      const text = message.text();
      if ([...ALWAYS_ALLOWED, ...allowConsole].some((pattern) => pattern.test(text))) return;
      problems.push(`${message.type()}: ${text}`);
    });
    page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
    await use(page);
    const violations = page.isClosed() ? [] : await page.evaluate(() => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [])
      .catch(() => []);
    expect(violations, 'Content-Security-Policy violations').toEqual([]);
    expect(problems, 'console errors and warnings').toEqual([]);
  },
});

export { expect };

/** Opens an address of the app and waits until the screen's title is in the header bar. */
export async function open(page: Page, path: string, heading?: string | RegExp): Promise<void> {
  await page.goto(path);
  if (heading !== undefined) await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
}
