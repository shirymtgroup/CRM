// Lead flow: the table and the board, the quick view, moving a lead's step and closing a lead with a reason.
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

test.beforeEach(async ({ page }) => {
  await page.goto('/flow?view=table');
  await expect(page.getByRole('heading', { level: 1, name: 'Lead flow' })).toBeVisible();
});

test('the board shows the steps, and a card opens its lead', async ({ page }) => {
  await page.getByRole('button', { name: 'Clear the filter: Needs me' }).click();
  await page.getByRole('radio', { name: 'Board' }).click();
  await expect(page).toHaveURL(/view=board/);
  const board = page.getByRole('region', { name: /lead flow/i });
  await expect(board.getByText('Hermon Analytics')).toBeVisible();
  await expect(board.getByText('Carmel Robotics')).toBeVisible();
  await board.getByText('Galil Foods').click();
  await expect(page).toHaveURL(`/leads/${IDS.leads.galil}`);
  await expect(page.getByRole('heading', { level: 1, name: 'A food-tech distributor in Bangalore' })).toBeVisible();
});

test('the overview counts the leads at each status, and a count lists its leads', async ({ page }) => {
  await page.goto('/flow');
  const status = page.getByRole('region', { name: 'Where the leads stand' });
  await status.getByRole('button', { name: /^E-mail sent/ }).click();
  await expect(page).toHaveURL(/view=overview.*status=email_sent/);
  await page.getByRole('row', { name: /Arava Agritech/ }).click();
  await expect(page.getByRole('link', { name: /Open the lead/ })).toBeVisible();
});

test('the overview fits a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/flow');
  await expect(page.getByRole('region', { name: 'Where the leads stand' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('a row opens the quick view, which links to the lead', async ({ page }) => {
  await page.getByRole('row', { name: /Galil Foods/ }).click();
  await expect(page.getByText('Recent activity')).toBeVisible();
  await expect(page.getByRole('link', { name: /Open the lead/ })).toHaveAttribute('href', `/leads/${IDS.leads.galil}`);
});

test('moves a lead to another step from the quick view', async ({ page, backend }) => {
  // Arava was written to two days ago (set on the companies board), so it waits for an answer and not for a person.
  await page.getByRole('button', { name: 'Clear the filter: Needs me' }).click();
  await page.getByRole('row', { name: /Arava Agritech/ }).click();
  await page.getByRole('button', { name: 'Set the step…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Set the step of Arava Agritech' });
  await dialog.getByLabel('Meeting').check();
  await dialog.getByLabel('Note').fill('Met them at the expo.');
  await dialog.getByRole('button', { name: 'Set the step' }).click();
  await expect(page.getByRole('status')).toContainText('Step set: Meeting');
  expect(backend.db.get('leads', IDS.leads.arava)).toMatchObject({ status: 'open', stage: 'meeting' });
});

test('closes a lead without a deal, with a reason', async ({ page, backend }) => {
  await page.getByRole('row', { name: /Golan Water/ }).click();
  await page.getByRole('button', { name: 'Close…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Close Golan Water' });
  await dialog.getByRole('button', { name: 'Close the lead' }).click();
  await expect(dialog.getByText('Closing without a deal needs a reason.')).toBeVisible();
  await dialog.getByLabel('Reason').selectOption('not_interested');
  await dialog.getByLabel('Note').fill('They chose a local partner.');
  await dialog.getByRole('button', { name: 'Close the lead' }).click();
  await expect(page.getByRole('status')).toContainText('Golan Water was closed');
  expect(backend.db.get('leads', IDS.leads.golan)).toMatchObject({ status: 'lost', close_reason: 'not_interested' });
});

test('shows the status of the companies board, and a message sent outside the CRM as waiting for an answer', async ({ page }) => {
  await page.getByRole('button', { name: 'Clear the filter: Needs me' }).click();
  await expect(page.getByRole('row', { name: /Arava Agritech/ })).toContainText('E-mail sent');
  await page.getByRole('row', { name: /Arava Agritech/ }).click();
  await expect(page.getByText('Waiting for a reply').first()).toBeVisible();
});
