// Meetings: schedule one from a lead, and summarise a past meeting with a follow-up task.
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

test('schedules a meeting from a lead', async ({ page, backend }) => {
  await page.goto(`/leads/${IDS.leads.arava}`);
  // Arava was already written to, so its next step is to wait; the Add menu offers this at any time.
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'Meeting' }).click();
  const dialog = page.getByRole('dialog', { name: 'Schedule a meeting' });
  await expect(dialog.getByText('A distributor for greenhouse controllers in India')).toBeVisible();
  await dialog.getByLabel('Purpose').fill('First call about distribution in India');
  await dialog.getByLabel('Date').fill('2026-12-17');
  await dialog.getByLabel('Time').fill('10:30');
  await dialog.getByRole('checkbox', { name: /Dana Levi/ }).check();
  await dialog.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Meeting scheduled: First call about distribution in India');
  const meeting = backend.db.rows('meetings').find((row) => row.title === 'First call about distribution in India');
  expect(meeting).toMatchObject({ lead_id: IDS.leads.arava, company_id: IDS.companies.arava, status: 'scheduled' });
  expect(new Date(String(meeting?.scheduled_at)).toISOString()).toBe('2026-12-17T08:30:00.000Z');
});

test('summarises a past meeting with a follow-up task', async ({ page, backend }) => {
  await page.goto('/meetings');
  await page.getByRole('radio', { name: /To summarize/ }).click();
  await page.getByRole('button', { name: 'Summarize' }).first().click();
  await page.getByLabel('What happened').fill('Ron wants a pilot in Pune next quarter.');
  await page.getByRole('button', { name: 'Add task' }).click();
  await page.getByLabel('What needs doing, task 1').fill('Send the pilot proposal');
  await page.getByLabel('Who does task 1').selectOption({ label: 'Shir Cohen' });
  await page.getByRole('button', { name: 'Save summary' }).click();
  await expect(page.getByRole('status')).toContainText('Summary saved, tasks created: 1');
  expect(backend.db.get('meetings', IDS.meetings.golanPast)).toMatchObject({ status: 'done' });
  expect(backend.db.rows('tasks').find((row) => row.description === 'Send the pilot proposal')).toMatchObject({ meeting_id: IDS.meetings.golanPast, assignee_id: backend.db.me });
});
