// Browser tests of the built app against the fake backend (e2e/fake): see apps/web/README.md, "Browser tests".
// Project "e2e": the flows and the accessibility checks; runs in CI. Project "visual": reference images, compared
// only on the platform they were made on (Windows), so CI does not run it.

import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4319);
/** A Chromium that is already on the machine (a cloud session, a locked-down PC), instead of the one Playwright downloads. */
const CHROMIUM = process.env.E2E_CHROMIUM;

export default defineConfig({
  testDir: './specs',
  outputDir: '../test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]] : 'list',
  timeout: 30_000,
  expect: { timeout: 7_000, toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: 'disabled', caret: 'hide' } },
  snapshotPathTemplate: '{testDir}/../visual/{arg}-{platform}{ext}',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
    locale: 'en-GB',
    timezoneId: 'Asia/Jerusalem',
    trace: 'retain-on-failure',
    // Nothing may leave the machine: the fake host does not resolve, and every request to it is answered by the fake.
    serviceWorkers: 'block',
    ...(CHROMIUM ? { launchOptions: { executablePath: CHROMIUM } } : {}),
  },
  projects: [
    { name: 'e2e', testIgnore: /visual\.spec\.ts/ },
    { name: 'visual', testMatch: /visual\.spec\.ts/ },
  ],
  webServer: {
    command: `node e2e/serve.ts dist-e2e ${PORT}`,
    cwd: '..',
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 20_000,
  },
});
