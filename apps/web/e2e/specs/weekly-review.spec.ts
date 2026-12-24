// The weekly review: one company at a time, a decision in two clicks, and the summary of the meeting.
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

test('goes over the companies, decides on each and sums up the meeting', async ({ page, backend }) => {
  await page.goto('/review');
  await page.getByRole('button', { name: 'Start' }).click();
  const names: string[] = [];
  for (const [first, second] of [['It fits', 'Shir Cohen'], ['Check first', 'Dana Mizrahi'], ['Not a fit', 'Wrong market']] as const) {
    const heading = page.getByRole('heading', { level: 2 });
    const name = await heading.innerText();
    names.push(name);
    await page.getByRole('button', { name: first }).click();
    const note = page.getByRole('textbox', { name: /What to check/ });
    if (first === 'Check first') await note.fill('Who decides?');
    await page.getByRole('button', { name: second, exact: true }).click();
    await expect(page.getByRole('heading', { level: 2, name })).toHaveCount(0);
  }
  await expect(page.getByRole('heading', { level: 2, name: 'Summary of the meeting' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'It fits' })).toContainText(names[0] ?? '');
  await expect(page.getByRole('region', { name: 'Check first' })).toContainText('Dana');
  const leads = Object.values(IDS.review).map((id) => backend.db.get('leads', id).status);
  expect(leads.sort()).toEqual(['open', 'rejected', 'verify']);
});

test('fits a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/review');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('button', { name: 'It fits' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
