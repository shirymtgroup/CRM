// The lead page: the same next step as the Lead flow screen, done from there, and the owner changed in place.
import { expect, test } from '../fixtures.ts';
import { IDS, YOSSI } from '../fake/seed.ts';

test('the next step of the page is the one the lead flow shows, and leads to where it is done', async ({ page }) => {
  await page.goto('/flow');
  await page.getByRole('row', { name: /Golan Water/ }).click();
  const title = await page.getByRole('complementary', { name: 'Golan Water' }).getByRole('region').first().getByRole('heading').textContent();
  await page.goto(`/leads/${IDS.leads.golan}`);
  await expect(page.getByRole('region', { name: title ?? '' })).toBeVisible();
  await page.getByRole('region', { name: title ?? '' }).getByRole('button', { name: 'Summarize' }).click();
  await expect(page.getByRole('heading', { name: 'First call about desalination' })).toBeVisible();
});

test('hands a lead over to another person', async ({ page, backend }) => {
  await page.goto(`/leads/${IDS.leads.arava}`);
  await page.getByRole('button', { name: /^Edit: Owner/ }).click();
  await page.getByRole('combobox', { name: 'Edit: Owner' }).selectOption({ label: YOSSI.display_name });
  await page.getByRole('combobox', { name: 'Edit: Owner' }).press('Enter');
  await expect(page.getByRole('status')).toContainText('Yossi Peretz is the owner now');
  expect(backend.db.get('leads', IDS.leads.arava)).toMatchObject({ owner_id: YOSSI.id });
});
