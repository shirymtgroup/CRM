// The company page: add a person, confirm a person an agent suggested, and confirm a contact's role.
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

test.beforeEach(async ({ page }) => {
  await page.goto(`/companies/${IDS.companies.arava}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Arava Agritech' })).toBeVisible();
});

test('adds a contact', async ({ page, backend }) => {
  await page.getByRole('button', { name: 'Add a contact' }).click();
  const panel = page.getByRole('complementary', { name: 'New contact' });
  await panel.getByLabel('Full name').fill('Tamar Oz');
  await panel.getByLabel('Job title').fill('Head of exports');
  await panel.getByLabel('E-mail').fill('tamar@arava.example');
  await panel.getByRole('button', { name: 'Add a contact' }).click();
  await expect(panel).toBeHidden();
  const people = page.getByRole('complementary', { name: 'People, details and markets' });
  await expect(people.getByText('Tamar Oz')).toBeVisible();
  expect(backend.db.rows('contacts').find((row) => row.full_name === 'Tamar Oz')).toMatchObject({ company_id: IDS.companies.arava, status: 'confirmed' });
});

test('confirms a suggested person', async ({ page }) => {
  await page.getByRole('button', { name: 'Confirm Lior Ben-David as a contact' }).click();
  await expect(page.getByRole('status')).toContainText('Lior Ben-David is now a contact');
  await expect(page.getByRole('button', { name: 'Actions for Lior Ben-David' })).toBeVisible();
});

test("confirms a contact's role with its source", async ({ page, backend }) => {
  await page.getByRole('button', { name: 'Actions for Omer Shani' }).click();
  await page.getByRole('menuitem', { name: 'Role checked today' }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirm the role of Omer Shani' });
  await dialog.getByRole('textbox').fill('https://arava.example/team');
  await dialog.getByRole('button', { name: 'Role checked' }).click();
  await expect(page.getByRole('status')).toContainText('The role of Omer Shani was checked today');
  expect(backend.db.get('contacts', 10)).toMatchObject({ verified: true, verified_source: 'https://arava.example/team' });
});

test.describe('a suggested person who is already a contact', () => {
  test.use({ seed: { change: (seed) => {
    const lior = seed.tables.contacts?.find((row) => row.id === 11);
    if (lior) lior.full_name = 'Dana Levi';
  } } });

  test('confirming says so plainly', async ({ page, backend }) => {
    await page.getByRole('button', { name: 'Confirm Dana Levi as a contact' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'already a confirmed contact' }))
      .toContainText('Dana Levi is already a confirmed contact of this company. Dismiss this suggestion.');
    expect(backend.db.get('contacts', 11).status).toBe('suggested');
  });
});
