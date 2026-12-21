// Tasks: my tasks and everyone's, ticking one off and taking that back, postponing, adding one from the address.
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

test('ticks a task off, which leaves the list and comes back with Undo', async ({ page, backend }) => {
  await page.goto('/tasks');
  const task = 'Call Dana about the controller price list';
  await expect(page.getByRole('button', { name: `Edit the task: ${task}` })).toBeVisible();
  await expect(page.getByText('Ask Noa Bar who runs procurement')).toHaveCount(0);
  await page.getByRole('checkbox', { name: `Mark as done: ${task}` }).click();
  await expect(page.getByRole('button', { name: `Edit the task: ${task}` })).toBeHidden();
  await expect.poll(() => backend.db.get('tasks', 71)).toMatchObject({ done: true });
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: `Edit the task: ${task}` })).toBeVisible();
  await expect.poll(() => backend.db.get('tasks', 71)).toMatchObject({ done: false });
});

test("shows everyone's tasks, one person's, and keeps that in the address", async ({ page }) => {
  await page.goto('/tasks');
  await page.getByRole('radio', { name: 'Everyone' }).click();
  await expect(page).toHaveURL(/view=all/);
  await expect(page.getByText('Ask Noa Bar who runs procurement')).toBeVisible();
  await expect(page.getByText('Check the new sensor line')).toBeVisible();
  await page.getByRole('button', { name: 'Person' }).click();
  await page.getByRole('menuitem', { name: /Dana/ }).click();
  await expect(page.getByText('Check the new sensor line')).toBeHidden();
  await page.reload();
  await expect(page.getByText('Ask Noa Bar who runs procurement')).toBeVisible();
  await expect(page.getByText('Check the new sensor line')).toBeHidden();
});

test('postpones a late task by a week from its row', async ({ page, backend }) => {
  await page.goto('/tasks');
  await page.getByRole('button', { name: /^Move the date:.*price list/ }).click();
  await page.getByRole('menuitem', { name: 'In a week' }).click();
  await expect(page.getByRole('status')).toContainText('21 Dec');
  await expect.poll(() => backend.db.get('tasks', 71)).toMatchObject({ due_date: '2026-12-21' });
});

test('adds a task for a company, opened from the command palette', async ({ page, backend }) => {
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search companies, people, leads or a screen…' }).fill('new task');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'New task' });
  await dialog.getByRole('textbox', { name: /Company/ }).fill('kinneret');
  await dialog.getByRole('button', { name: 'Kinneret Pumps' }).click();
  await dialog.getByRole('textbox', { name: /What needs doing/ }).fill('Ask for the pump catalogue');
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL('/tasks');
  await expect.poll(() => backend.db.rows('tasks').find((row) => row.description === 'Ask for the pump catalogue')).toMatchObject({ company_id: IDS.companies.kinneret, done: false });
});
