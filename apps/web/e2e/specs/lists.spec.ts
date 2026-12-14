// Lists: a watch list from a CSV file, excluding a company, and adding and removing a do-not-contact entry.
import { expect, test } from '../fixtures.ts';

const CSV = 'Company,Website,Country\nYarden Filters,yarden.example,Israel\nTiberias Valves,tiberias.example,Israel\nBeersheba Membranes,beersheba.example,Israel\n';

test('imports a watch list from a CSV file', async ({ page, backend }) => {
  await page.goto('/lists');
  await expect(page.getByRole('heading', { level: 1, name: 'Lists' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Israeli water exporters/ })).toBeVisible();
  await page.getByRole('button', { name: 'New watch list' }).click();
  const dialog = page.getByRole('dialog', { name: 'New watch list from a CSV file' });
  await dialog.getByLabel('List name').fill('Galilee food exporters');
  await dialog.getByLabel('CSV file').setInputFiles({ name: 'exporters.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await expect(dialog.getByText('Ready to import: 3 companies.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Create the list (3)' }).click();
  await expect(page.getByRole('status')).toContainText('Added: 3');
  const list = backend.db.rows('watch_lists').find((row) => row.name === 'Galilee food exporters');
  expect(backend.db.rows('watch_list_entries').filter((row) => row.watch_list_id === list?.id).map((row) => row.name))
    .toEqual(['Yarden Filters', 'Tiberias Valves', 'Beersheba Membranes']);
});

test('excludes a company', async ({ page, backend }) => {
  await page.goto('/lists?tab=excluded');
  await expect(page.getByRole('row', { name: /Dead Sea Minerals/ })).toBeVisible();
  await page.getByRole('button', { name: 'Exclude a company' }).click();
  const dialog = page.getByRole('dialog', { name: 'Exclude a company' });
  await dialog.getByLabel('Company').fill('Mitzpe Ramon Mining');
  await dialog.getByRole('button', { name: 'Exclude a company' }).click();
  await expect(page.getByRole('status')).toContainText('Company excluded');
  await expect(page.getByRole('row', { name: /Mitzpe Ramon Mining/ })).toBeVisible();
  expect(backend.db.rows('exclusions').some((row) => row.kind === 'company' && row.name === 'Mitzpe Ramon Mining')).toBe(true);
});

test('adds and removes a do-not-contact entry', async ({ page, backend }) => {
  await page.goto('/lists?tab=contact');
  await expect(page.getByRole('row', { name: /noa.bar@sharon.example/ })).toBeVisible();
  await page.getByRole('button', { name: 'Add an entry' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add to the do-not-contact list' });
  await dialog.getByLabel('Address').fill('Ops@Hula.example');
  await dialog.getByLabel('Reason').fill('Asked at the trade show');
  await dialog.getByRole('button', { name: 'Add an entry' }).click();
  await expect(page.getByRole('status')).toContainText('Added to the do-not-contact list');
  await expect(page.getByRole('row', { name: /ops@hula.example/ })).toBeVisible();
  await page.getByRole('button', { name: 'Remove ops@hula.example' }).click();
  await page.getByRole('dialog', { name: 'Remove ops@hula.example from the list?' }).getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('status')).toContainText('Removed ops@hula.example');
  await expect(page.getByRole('row', { name: /ops@hula.example/ })).toHaveCount(0);
  expect(backend.db.rows('exclusions').some((row) => row.value === 'ops@hula.example')).toBe(false);
});
