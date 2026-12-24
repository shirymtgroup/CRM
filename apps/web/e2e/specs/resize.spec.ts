// Resizable panes: drag the edge between the review queue (a rail at the end side) and the open lead, in Hebrew
// (right to left) and English, and the width stays after a reload; the record rail of a company page resizes from its start edge.
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

const width = async (locator: Locator) => (await locator.boundingBox())?.width ?? 0;

async function drag(page: Page, handle: Locator, by: number) {
  const box = await handle.boundingBox();
  if (!box) throw new Error('no handle');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by / 2, y);
  await page.mouse.move(x + by, y);
  await page.mouse.up();
}

const master = (page: Page) => page.locator('[data-pane="master"]');

test.describe('in Hebrew', () => {
  test.use({ language: 'he' });

  test('the review queue widens when its edge is dragged toward the lead, and keeps the width', async ({ page }) => {
    await page.goto('/review/list');
    await expect(page.getByRole('listbox')).toBeVisible();
    const before = await width(master(page));
    // The queue is on the left: its edge moves right to widen it.
    await drag(page, master(page).getByRole('separator'), 120);
    expect(await width(master(page))).toBeCloseTo(before + 120, -1);
    await page.reload();
    await expect(page.getByRole('listbox')).toBeVisible();
    expect(await width(master(page))).toBeCloseTo(before + 120, -1);
    await master(page).getByRole('separator').dblclick();
    expect(await width(master(page))).toBeCloseTo(before, -1);
  });
});

test('in English the queue edge moves left to widen it, and the arrow keys move it', async ({ page }) => {
  await page.goto('/review/list');
  await expect(page.getByRole('listbox')).toBeVisible();
  const before = await width(master(page));
  const handle = master(page).getByRole('separator');
  await drag(page, handle, -100);
  expect(await width(master(page))).toBeCloseTo(before + 100, -1);
  await handle.focus();
  await page.keyboard.press('ArrowRight');
  expect(await width(master(page))).toBeCloseTo(before + 84, -1);
});

test('the record rail resizes from its start edge', async ({ page }) => {
  await page.goto(`/companies/${IDS.companies.arava}`);
  const rail = page.locator('aside').filter({ has: page.getByRole('separator') });
  await expect(rail).toBeVisible();
  const before = await width(rail);
  await drag(page, rail.getByRole('separator'), -80);
  expect(await width(rail)).toBeCloseTo(before + 80, -1);
});
