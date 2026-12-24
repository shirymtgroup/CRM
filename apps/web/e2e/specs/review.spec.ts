// Review: open a lead, accept, reject with a reason, and a refusal from the database that brings the lead back.
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

test.beforeEach(async ({ page }) => {
  await page.goto('/review/list');
  await expect(page.getByRole('heading', { level: 1, name: 'All leads' })).toBeVisible();
});

const queue = (page: Page) => page.getByRole('listbox', { name: 'Leads to decide on' });

test('opens a lead from the queue and accepts it', async ({ page, backend }) => {
  await queue(page).getByRole('option', { name: /Negev Solar/ }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Negev Solar' })).toBeVisible();
  await queue(page).getByRole('option', { name: /AquaPure Systems/ }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'AquaPure Systems' })).toBeVisible();
  await page.getByRole('button', { name: /^Accept/ }).click();
  await expect(page.getByRole('status')).toContainText('AquaPure Systems was accepted and is in the lead flow');
  await expect(queue(page).getByRole('option', { name: /AquaPure Systems/ })).toHaveCount(0);
  expect(backend.db.get('leads', IDS.review.aquapure)).toMatchObject({ status: 'open', stage: 'approach' });
});

test('rejects a lead with a reason', async ({ page, backend }) => {
  await queue(page).getByRole('option', { name: /Tavor Dairy Tech/ }).click();
  await page.getByRole('button', { name: /^Reject/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Reject Tavor Dairy Tech' });
  await dialog.getByRole('button', { name: 'Reject' }).click();
  await expect(dialog.getByText('Rejecting needs a reason.')).toBeVisible();
  await dialog.getByLabel('Reason').selectOption('wrong_market');
  await dialog.getByLabel('Note').fill('Punjab is not a market we serve.');
  await dialog.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByRole('status')).toContainText('Tavor Dairy Tech was rejected and excluded from searches');
  expect(backend.db.get('leads', IDS.review.tavor)).toMatchObject({ status: 'rejected', decision_reason: 'wrong_market' });
  await page.getByRole('radio', { name: 'Rejected' }).click();
  await expect(queue(page).getByRole('option', { name: /Tavor Dairy Tech/ })).toBeVisible();
});

test('a refusal from the database brings the lead back with the reason', async ({ page, backend }) => {
  backend.failNext('decide_lead', { message: 'Only the owner of a lead can decide it.', code: '42501', status: 403 });
  await queue(page).getByRole('option', { name: /Negev Solar/ }).click();
  await page.keyboard.press('a');
  await expect(page.getByRole('alert').filter({ hasText: 'The decision was not saved' })).toContainText('Only the owner of a lead can decide it.');
  await expect(queue(page).getByRole('option', { name: /Negev Solar/ })).toHaveAttribute('aria-selected', 'true');
  expect(backend.db.get('leads', IDS.review.negev).status).toBe('needs_review');
});

test('records that the distributor search is still live', async ({ page, backend }) => {
  await queue(page).getByRole('option', { name: /AquaPure Systems/ }).click();
  const live = page.getByRole('group', { name: 'Is the page still live?' });
  await expect(live).toContainText('Not checked whether the page is still live.');
  await live.getByRole('button', { name: 'Still live' }).click();
  await expect(live).toContainText('Still live, checked 14/12/2026');
  expect(backend.db.get('leads', IDS.review.aquapure)).toMatchObject({ trigger_live: true, trigger_checked_at: backend.db.nowIso });
});

test('asks for no decision on a company YMT excluded (R-EXC-05)', async ({ page, backend }) => {
  await expect(queue(page).getByRole('option', { name: /Negev Solar/ })).toBeVisible();
  await expect(page.getByLabel('2 waiting').first()).toBeVisible();
  const companyId = backend.db.get('leads', 13)?.company_id;
  backend.db.insert('exclusions', { kind: 'company', name: 'Negev Solar', company_id: companyId, reason: 'Works with a competitor' });
  await page.reload();
  await expect(queue(page).getByRole('option', { name: /AquaPure Systems/ })).toBeVisible();
  await expect(queue(page).getByRole('option', { name: /Negev Solar/ })).toHaveCount(0);
  await expect(page.getByLabel('1 waiting').first()).toBeVisible();
});
