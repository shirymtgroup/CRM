// Every screen on a phone: the page is never wider than the screen, so nothing slides sideways under the thumb.
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

const PATHS = [
  '/today', '/review', '/review/list', '/flow', '/flow?view=table', '/flow?view=board', '/outreach', '/outreach?view=followups', '/meetings', '/meetings?view=week',
  '/tasks', '/companies', `/companies/${IDS.companies.arava}`, `/leads/${IDS.leads.arava}`, '/search', `/search/${IDS.templates.water}`, '/search/new', '/lists',
  '/lists?tab=excluded', `/lists/watch/${IDS.watchList}`, '/reports', '/settings/general', '/settings/outreach', '/settings/people', '/settings/agent', '/settings/audit',
];

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

const HALF = Math.ceil(PATHS.length / 2);

for (const language of ['he', 'en'] as const) {
  test.describe(language, () => {
    test.use({ language });
    for (const [part, paths] of [PATHS.slice(0, HALF), PATHS.slice(HALF)].entries()) {
      test(`every screen fits the width of the screen, part ${part + 1}`, async ({ page }) => {
        for (const path of paths) {
          await page.goto(path);
          await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
          await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
          expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(375);
        }
      });
    }
  });
}

test('a company is opened from its card, and its status is changed on the card', async ({ page }) => {
  await page.goto('/companies');
  const card = page.getByRole('listitem').filter({ hasText: 'Arava Agritech' });
  await card.getByRole('button', { name: /^Status:/ }).tap();
  await page.getByRole('option', { name: 'Proposal' }).tap();
  await expect(card.getByRole('button', { name: 'Status: Proposal' })).toBeVisible();
  await card.getByRole('button', { name: 'Arava Agritech', exact: true }).tap();
  await expect(page.getByRole('complementary', { name: /Arava Agritech/ })).toBeVisible();
});
