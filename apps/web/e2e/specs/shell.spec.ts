// The frame around the screens: Hebrew and right-to-left, the keyboard (command palette, "g" shortcuts, the shortcut
// list), deep links, old addresses, the page for an unknown address, the Settings sections, and the Content-Security-Policy.
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures.ts';
import { FAKE_SUPABASE_HOST } from '../serve.ts';
import { IDS } from '../fake/seed.ts';

const h1 = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });

test.describe('Hebrew', () => {
  test('switching the language turns the page right-to-left and keeps it after a reload', async ({ page }) => {
    await page.goto('/today');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await page.getByRole('button', { name: 'Shir Cohen: your account' }).click();
    await page.getByRole('menuitem', { name: 'עברית' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'he');
    await expect(page.getByRole('navigation', { name: 'ניווט ראשי' })).toBeVisible();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  });

  test.describe('names in Latin letters', () => {
    test.use({ language: 'he' });
    /** How far the text of an element ends from the start (right) edge of its box. */
    const gapAtStart = (page: Page, text: string) => page.getByText(text, { exact: true }).first().evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return Math.abs(element.getBoundingClientRect().right - range.getBoundingClientRect().right);
    });

    test('line up with the Hebrew text around them', async ({ page }) => {
      await page.goto('/today');
      await expect(page.getByText('Golan Water', { exact: true }).first()).toBeVisible();
      expect(await gapAtStart(page, 'Golan Water')).toBeLessThan(2);
      expect(await gapAtStart(page, 'Call Dana about the controller price list')).toBeLessThan(2);
      await page.goto(`/leads/${IDS.leads.arava}`);
      await expect(page.getByText('Dana Levi', { exact: true }).first()).toBeVisible();
      expect(await gapAtStart(page, 'Dana Levi')).toBeLessThan(2);
    });
  });

  test.describe('every main area renders in Hebrew', () => {
    test.use({ language: 'he' });
    for (const [path, title] of [
      ['/today', 'היום'], ['/review', 'סקירה'], ['/tasks', 'משימות'], ['/flow', 'תהליך לידים'], ['/outreach', 'פניות'], ['/meetings', 'פגישות'],
      ['/companies', 'חברות'], [`/companies/${IDS.companies.arava}`, 'Arava Agritech'], [`/leads/${IDS.leads.arava}`, 'A distributor for greenhouse controllers in India'],
      ['/search', 'תבניות חיפוש'], ['/lists', 'רשימות'], ['/reports', 'דוחות'], ['/settings/general', 'כללי'],
    ] as const) {
      test(path, async ({ page }) => {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        await expect(h1(page, title)).toBeVisible();
      });
    }
  });
});

test.describe('keyboard', () => {
  test('Ctrl+K opens the command palette, which goes to a screen', async ({ page }) => {
    await page.goto('/today');
    await expect(h1(page, 'Today')).toBeVisible();
    await page.keyboard.press('Control+k');
    const search = page.getByRole('combobox', { name: 'Search companies, people, leads or a screen…' });
    await expect(search).toBeFocused();
    await search.fill('lists');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/lists');
    await expect(h1(page, 'Lists')).toBeVisible();
  });

  test('the palette finds a company, and offers it again as a recent one', async ({ page }) => {
    await page.goto('/today');
    await expect(h1(page, 'Today')).toBeVisible();
    await page.keyboard.press('Control+k');
    const search = page.getByRole('combobox', { name: 'Search companies, people, leads or a screen…' });
    await search.fill('arava');
    await expect(page.getByRole('option', { name: /Arava Agritech/ }).first()).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/companies/${IDS.companies.arava}`);
    await expect(h1(page, 'Arava Agritech')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('option', { name: /Arava Agritech/ })).toBeVisible();
  });

  test('a page shortcut and a "g" shortcut that share a letter do not both fire', async ({ page, backend }) => {
    const before = JSON.stringify(backend.db.rows('leads'));
    await page.goto(`/leads/${IDS.leads.arava}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('g');
    await page.keyboard.press('m');
    await expect(page).toHaveURL('/meetings');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(JSON.stringify(backend.db.rows('leads'))).toBe(before);
  });

  test('the palette switches the theme', async ({ page }) => {
    await page.goto('/today');
    await expect(h1(page, 'Today')).toBeVisible();
    await page.keyboard.press('/');
    await page.getByRole('combobox', { name: 'Search companies, people, leads or a screen…' }).fill('dark');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('"g" shortcuts go to each screen, and "?" lists the shortcuts', async ({ page }) => {
    await page.goto('/today');
    await expect(h1(page, 'Today')).toBeVisible();
    for (const [keys, path, title] of [
      ['r', '/review', 'Review'], ['k', '/tasks', 'Tasks'], ['f', '/flow', 'Lead flow'], ['o', '/outreach', 'Outreach'], ['m', '/meetings', 'Meetings'], ['d', '/calls', 'Call preparation'],
      ['c', '/companies', 'Companies'], ['s', '/search', 'Search templates'], ['l', '/lists', 'Lists'], ['p', '/reports', 'Reports'],
      [',', '/settings/general', 'General'], ['t', '/today', 'Today'],
    ] as const) {
      await page.keyboard.press('g');
      await page.keyboard.press(keys);
      await expect(page).toHaveURL(path);
      await expect(h1(page, title)).toBeVisible();
    }
    await page.keyboard.press('Shift+?');
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('the skip link moves focus to the content', async ({ page }) => {
    await page.goto('/today');
    await expect(h1(page, 'Today')).toBeVisible();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main$/);
  });
});

test.describe('addresses', () => {
  test('a deep link opens its record and keeps its filters', async ({ page }) => {
    await page.goto(`/outreach?view=followups`);
    await expect(page.getByRole('radio', { name: /Follow-ups due/ })).toBeChecked();
    await page.goto(`/leads/${IDS.leads.galil}`);
    await expect(page.getByRole('link', { name: 'Lead flow' }).first()).toHaveAttribute('aria-current', 'page');
    await page.goto('/lists?tab=contact');
    await expect(page.getByRole('tab', { name: 'Do not contact' })).toHaveAttribute('aria-selected', 'true');
  });

  for (const [from, to, title] of [
    ['/approvals', '/outreach?view=approve', 'Outreach'],
    ['/conversations', '/outreach?view=followups', 'Outreach'],
    ['/research', '/review', 'Review'],
    [`/research/cards/${IDS.leads.arava}`, `/leads/${IDS.leads.arava}`, /Arava|greenhouse/],
    ['/research/templates', '/search', 'Search templates'],
    ['/research/excluded', '/lists?tab=excluded', 'Lists'],
    ['/reports/outreach', '/reports?tab=outreach', 'Reports'],
    ['/calendar', '/meetings', 'Meetings'],
    ['/', '/today', 'Today'],
  ] as const) {
    test(`the old address ${from} leads to ${to}`, async ({ page }) => {
      await page.goto(from);
      await expect(page).toHaveURL(to);
      await expect(page.getByRole('heading', { name: title }).first()).toBeVisible();
    });
  }

  test('an unknown address shows the page-not-found screen inside the frame', async ({ page }) => {
    await page.goto('/no/such/screen');
    await expect(h1(page, 'This page does not exist')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
    await page.getByRole('link', { name: 'Go to Today' }).click();
    await expect(page).toHaveURL('/today');
    await page.goto('/settings/nothing-here');
    await expect(h1(page, 'This page does not exist')).toBeVisible();
  });
});

test.describe('Installed on a phone', () => {
  test('the manifest names icons that exist and shortcuts to real screens', async ({ page }) => {
    await page.goto('/today');
    const address = await page.locator('link[rel="manifest"]').getAttribute('href') ?? '';
    const manifest = await (await page.request.get(address)).json() as { icons: { src: string; type: string }[]; shortcuts: { url: string }[] };
    for (const icon of manifest.icons) expect((await page.request.get(icon.src)).headers()['content-type'], icon.src).toBe(icon.type);
    for (const { url } of manifest.shortcuts) {
      await page.goto(url);
      await expect(page).toHaveURL(url);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expect(h1(page, 'This page does not exist')).toHaveCount(0);
    }
  });

  test('the browser’s own bars take the colour of the app in both themes', async ({ page }) => {
    // Both written the way the browser writes a colour, because the build shortens "#FFFFFF" to "#fff".
    const colours = () => page.evaluate(() => {
      const probe = document.createElement('i');
      return [document.querySelector('meta[name="theme-color"]')?.getAttribute('content'), getComputedStyle(document.documentElement).getPropertyValue('--surface')].map((value) => {
        probe.style.color = value ?? '';
        return probe.style.color;
      });
    });
    await page.goto('/settings/general');
    for (const theme of ['Dark', 'Light']) {
      await page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: theme }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());
      const [bar, surface] = await colours();
      expect(bar).toBe(surface);
    }
  });
});

test.describe('Settings', () => {
  test('General switches language and theme', async ({ page }) => {
    await page.goto('/settings');
    await expect(page).toHaveURL('/settings/general');
    await page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('radiogroup', { name: 'Language' }).getByRole('radio', { name: 'עברית' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(h1(page, 'כללי')).toBeVisible();
  });

  test('People lists who may sign in, with who is active', async ({ page }) => {
    await page.goto('/settings/people');
    const table = page.getByRole('table', { name: 'People' });
    await expect(table.getByRole('row', { name: /Shir Cohen.*You.*Active/ })).toBeVisible();
    await expect(table.getByRole('row', { name: /Dana Mizrahi.*Active/ })).toBeVisible();
    await expect(table.getByRole('row', { name: /Yossi Peretz.*No changes for 30 days.*Nothing yet/ })).toBeVisible();
  });

  test('the audit log filters by person, kind of record and agent', async ({ page }) => {
    await page.goto('/settings/audit');
    const table = page.getByRole('table', { name: 'Audit log' });
    await expect(table.getByRole('row')).toHaveCount(4);
    await page.getByLabel('Only changes made by an agent').check();
    await expect(table.getByRole('row')).toHaveCount(2);
    await expect(table.getByRole('row', { name: /Shir Cohen agent Added · Lead #12/ })).toBeVisible();
    await page.getByLabel('Only changes made by an agent').uncheck();
    await page.getByLabel('Person', { exact: true }).selectOption({ label: 'Dana Mizrahi' });
    await expect(table.getByRole('row', { name: /Dana Mizrahi Added · List entry #2/ })).toBeVisible();
    await page.getByLabel('Kind of record').selectOption('leads');
    await expect(page.getByText('No change matches these filters.')).toBeVisible();
  });
});

test.describe('Content-Security-Policy', () => {
  // The browser reports the blocked request below in the console.
  test.use({ allowConsole: [[/Refused to connect/, /Content Security Policy/], { scope: 'test' }] });

  test('the server sends the policy of public/_headers, and the app runs under it', async ({ page }) => {
    const response = await page.goto('/today');
    const policy = response?.headers()['content-security-policy'] ?? '';
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("script-src 'self'");
    expect(policy).toContain(`connect-src 'self' https://${FAKE_SUPABASE_HOST} wss://${FAKE_SUPABASE_HOST}`);
    expect(policy).toContain("frame-ancestors 'none'");
    await expect(h1(page, 'Today')).toBeVisible();
    // The fixture fails the test on any violation; here one is made on purpose and must be blocked.
    const blocked = await page.evaluate(async () => {
      try {
        await fetch('https://elsewhere.e2e.test/steal');
        return false;
      } catch {
        return true;
      }
    });
    expect(blocked).toBe(true);
    const violations = await page.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations.splice(0));
    expect(violations).toEqual([expect.stringContaining('connect-src')]);
  });
});
