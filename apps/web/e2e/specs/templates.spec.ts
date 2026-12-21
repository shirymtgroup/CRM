// Search templates: create one, and edit its criteria into a new version with a change note.
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

test('creates a template, which starts paused as version 1', async ({ page, backend }) => {
  await page.goto('/search');
  await expect(page.getByRole('heading', { level: 1, name: 'Search templates' })).toBeVisible();
  await expect(page.getByRole('row', { name: /INWATER Water technology for India Active/ })).toBeVisible();
  await page.getByRole('link', { name: /New template/ }).click();
  await page.getByLabel('Code').fill('VNMED');
  await page.getByLabel('Name', { exact: false }).first().fill('Medical devices for Vietnam');
  await page.getByLabel('Target countries').fill('Vietnam');
  await page.getByLabel('Implementation partner').check();
  await page.getByLabel('When to accept').fill('A hospital tender or a distributor search in Vietnam.');
  await page.getByLabel('What YMT proposes').fill('A local implementation partner.');
  await page.getByRole('button', { name: 'Create template' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Medical devices for Vietnam' })).toBeVisible();
  const created = backend.db.rows('search_templates').find((row) => row.code === 'VNMED');
  expect(created).toMatchObject({ status: 'paused', owner_id: backend.db.me });
  expect(backend.db.rows('search_template_versions').filter((row) => row.search_template_id === created?.id)).toMatchObject([
    { version: 1, change_note: 'Initial version', target_countries: ['Vietnam'] },
  ]);
});

test('edits the criteria into a new version with a change note', async ({ page, backend }) => {
  await page.goto(`/search/${IDS.templates.water}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Water technology for India' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit What to look for' }).click();
  await page.getByLabel('Target countries').fill('India\nSri Lanka');
  await page.getByLabel('What changed').fill('Added Sri Lanka');
  await page.getByRole('button', { name: 'Save as version 3' }).click();
  await expect(page.getByRole('status')).toContainText('Saved as version 3');
  await expect(page.getByRole('button', { name: /^Version\s*3\D/ })).toContainText('Added Sri Lanka');
  const current = backend.db.get('search_templates', IDS.templates.water).current_version_id;
  expect(backend.db.get('search_template_versions', current)).toMatchObject({ version: 3, change_note: 'Added Sri Lanka', target_countries: ['India', 'Sri Lanka'] });
});
