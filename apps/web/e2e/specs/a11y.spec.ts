// Accessibility: axe-core (WCAG 2.1 A and AA rules) on every main screen, in both themes and both languages, plus
// the sign-in page, the agent's consent page and a few open dialogs. A violation fails the test with what and where.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

const SCREENS: readonly (readonly [name: string, path: string])[] = [
  ['today', '/today'],
  ['review', '/review'],
  ['review-list', '/review/list'],
  ['tasks', '/tasks'],
  ['flow', '/flow?view=table'],
  ['flow-overview', '/flow'],
  ['flow-board', '/flow?view=board'],
  ['outreach', '/outreach'],
  ['outreach-followups', '/outreach?view=followups'],
  ['meetings', '/meetings'],
  ['meetings-week', '/meetings?view=week'],
  ['meeting', '/meetings?meeting=41'],
  ['calls', '/calls'],
  ['calls-new', '/calls?new=1'],
  ['companies', '/companies'],
  ['company', `/companies/${IDS.companies.arava}`],
  ['lead', `/leads/${IDS.leads.arava}`],
  ['templates', '/search'],
  ['template', `/search/${IDS.templates.water}`],
  ['template-new', '/search/new'],
  ['lists', '/lists'],
  ['lists-contact', '/lists?tab=contact'],
  ['watch-list', '/lists/watch/1'],
  ['reports', '/reports'],
  ['reports-research', '/reports?tab=research'],
  ['reports-outreach', '/reports?tab=outreach'],
  ['settings-general', '/settings/general'],
  ['settings-outreach', '/settings/outreach'],
  ['settings-people', '/settings/people'],
  ['settings-agent', '/settings/agent'],
  ['settings-audit', '/settings/audit'],
  ['not-found', '/no/such/page'],
];

/** Waits until the screen has drawn its data: no skeletons, no busy regions. */
async function settled(page: Page) {
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"], .animate-pulse')).toHaveCount(0);
}

async function audit(page: Page) {
  // Text that is still fading in has less contrast than it ends with: let the entrance animations finish first.
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
    .map((animation) => animation.finished.catch(() => undefined))));
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const found = result.violations.map((violation) => ({
    rule: violation.id,
    impact: violation.impact,
    help: violation.help,
    where: violation.nodes.slice(0, 5).map((node) => `${node.target.join(' ')} — ${node.failureSummary?.split('\n').slice(1, 3).join(' ') ?? ''}`),
  }));
  expect(found).toEqual([]);
}

for (const language of ['en', 'he'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test.describe(`${language} ${theme}`, () => {
      test.use({ language, theme });

      for (const [name, path] of SCREENS) {
        test(name, async ({ page }) => {
          await page.goto(path);
          await settled(page);
          await audit(page);
        });
      }

      test('a dialog: closing a lead', async ({ page }) => {
        await page.goto(`/leads/${IDS.leads.golan}`);
        await settled(page);
        await page.getByRole('button', { name: language === 'en' ? 'Close lead' : 'סגירת הליד' }).click();
        await page.getByRole('menuitem', { name: language === 'en' ? 'Close as lost' : 'סגירה בלי עסקה' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await audit(page);
      });

      test('a menu: the account', async ({ page }) => {
        await page.goto('/today');
        await settled(page);
        await page.getByRole('button', { name: /^Shir Cohen: / }).click();
        await expect(page.getByRole('menu')).toBeVisible();
        await audit(page);
      });

      test('the command palette', async ({ page }) => {
        await page.goto('/today');
        await settled(page);
        await page.keyboard.press('Control+k');
        await expect(page.getByRole('dialog')).toBeVisible();
        await audit(page);
      });
    });
  }
}

test.describe('signed out', () => {
  test.use({ backendOptions: { signedIn: false } });
  for (const language of ['en', 'he'] as const) {
    test.describe(language, () => {
      test.use({ language });
      test('the sign-in page', async ({ page }) => {
        await page.goto('/today');
        await expect(page.getByRole('button', { name: language === 'en' ? 'Sign in with Google' : /Google/ })).toBeVisible();
        await audit(page);
      });
    });
  }
});

test.describe('the consent page', () => {
  test.use({ backendOptions: { consent: {
    authorizationId: 'auth-a11y', clientName: 'Claude', clientUri: 'https://claude.ai.test', redirectUri: 'https://agent.e2e.test/callback',
    approveUrl: 'https://agent.e2e.test/ok', denyUrl: 'https://agent.e2e.test/no',
  } } });
  for (const theme of ['light', 'dark'] as const) {
    test.describe(theme, () => {
      test.use({ theme });
      test('approve or deny', async ({ page }) => {
        await page.goto('/oauth/consent?authorization_id=auth-a11y');
        await expect(page.getByRole('button', { name: 'Approve' })).toBeVisible();
        await audit(page);
      });
    });
  }
});
