// Visual reference images: each main screen in light and dark, English and Hebrew, at desktop width, and a few at a
// phone's width. Fixed data (fake/seed.ts), a fixed clock, reduced motion and animations off make every run alike.
// The images are made on Windows (e2e/visual/*-win32.png), so this project runs only on demand, not in CI:
//   npm run e2e:visual -w apps/web          compare with the images
//   npm run e2e:visual:update -w apps/web   make them again after a deliberate change, then look at the diff
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

const SCREENS: readonly (readonly [name: string, path: string])[] = [
  ['today', '/today'],
  ['review', '/review/list'],
  ['flow', '/flow?view=table'],
  ['flow-overview', '/flow'],
  ['flow-board', '/flow?view=board'],
  ['outreach', '/outreach'],
  ['meetings', '/meetings?view=summarize'],
  ['companies', '/companies'],
  ['company', `/companies/${IDS.companies.arava}`],
  ['lead', `/leads/${IDS.leads.arava}`],
  ['templates', '/search'],
  ['lists', '/lists'],
  ['reports', '/reports'],
  ['settings', '/settings/outreach'],
];

const NARROW: readonly (readonly [name: string, path: string])[] = [
  ['today', '/today'],
  ['review', '/review/list'],
  ['flow', '/flow?view=table'],
  ['companies', '/companies'],
];

test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function ready(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"], .animate-pulse')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  // The caret and a hovered element would differ between runs.
  await page.mouse.move(0, 0);
}

for (const language of ['en', 'he'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${language} ${theme}`, () => {
      test.use({ language, theme });
      for (const [name, path] of SCREENS) {
        test(name, async ({ page }) => {
          await ready(page, path);
          await expect(page).toHaveScreenshot(`${name}-${language}-${theme}.png`);
        });
      }
    });
  }
}

test.describe('phone width', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const [name, path] of NARROW) {
    test(name, async ({ page }) => {
      await ready(page, path);
      await expect(page).toHaveScreenshot(`${name}-narrow-en-light.png`);
    });
  }
});
