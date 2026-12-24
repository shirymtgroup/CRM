// The lead page: the same next step as the Lead flow screen, done from there, and the owner changed in place.
import { expect, test } from '../fixtures.ts';
import { IDS, YOSSI } from '../fake/seed.ts';

test('the next step of the page is the one the lead flow shows, and leads to where it is done', async ({ page }) => {
  await page.goto('/flow?view=table');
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

test('renames the lead in its title: Enter saves', async ({ page, backend }) => {
  await page.goto(`/leads/${IDS.leads.arava}`);
  await page.getByRole('heading', { level: 1 }).hover();
  await page.getByRole('button', { name: 'Edit: Business need' }).click();
  await page.getByRole('textbox', { name: 'Edit: Business need' }).fill('Two distributors for greenhouse controllers');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Two distributors for greenhouse controllers' })).toBeVisible();
  expect(backend.db.get('leads', IDS.leads.arava)).toMatchObject({ business_need: 'Two distributors for greenhouse controllers' });
});

test('schedules a meeting and closes the lead from the menus of the header', async ({ page, backend }) => {
  await page.goto(`/leads/${IDS.leads.arava}`);
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'Meeting' }).click();
  await expect(page.getByRole('dialog', { name: 'Schedule a meeting' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Close lead' }).click();
  await page.getByRole('menuitem', { name: /^Mark as won/ }).click();
  await page.getByRole('dialog', { name: 'Mark the lead as won?' }).getByRole('button', { name: 'Mark as won' }).click();
  await expect(page.getByRole('status')).toContainText('The lead was won');
  expect(backend.db.get('leads', IDS.leads.arava)).toMatchObject({ status: 'won' });
});

test('two markets edited one after the other are both kept and shown', async ({ page, backend }) => {
  const companyId = Number(backend.db.get('leads', IDS.leads.arava).company_id);
  backend.db.update('companies', backend.db.get('companies', companyId), { markets: { india: { status: 'exploring', fit: 'unknown', note: null, source_url: null, checked_at: null } } });
  await page.goto(`/leads/${IDS.leads.arava}`);
  for (const [market, note] of [['India', 'Office in Pune'], ['Japan', 'Asked in May']] as const) {
    await page.getByRole('button', { name: `Edit market: ${market}` }).click();
    await page.getByRole('dialog').getByLabel('Note').fill(note);
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('button', { name: `Edit market: ${market}` })).toContainText(note);
  }
  expect(backend.db.get('companies', companyId).markets).toMatchObject({ india: { note: 'Office in Pune' }, japan: { note: 'Asked in May' } });
});
