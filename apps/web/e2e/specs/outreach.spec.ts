// Outreach: a first approach composed from a lead, a draft the gates block, approving, marking as sent, follow-ups due.
import type { Page } from '@playwright/test';
import { expect, test as e2e } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

const it = e2e;
const drafts = (page: Page, name: string) => page.getByRole('listbox', { name });

it('composes a first approach from a lead; it waits for approval', async ({ page, backend }) => {
  await page.goto(`/leads/${IDS.leads.arava}`);
  // Arava was already written to, so its next step is to wait; the Add menu offers this at any time.
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'First approach' }).click();
  const dialog = page.getByRole('dialog', { name: 'First approach to Arava Agritech' });
  await dialog.getByRole('button', { name: 'E-mail to Dana Levi' }).click();
  await dialog.getByLabel('Subject').fill('Greenhouse controllers in India');
  await dialog.getByLabel('Message').fill('Dear Dana,\nWe help Israeli agritech companies find distributors in India.');
  await dialog.getByRole('button', { name: 'Save the draft' }).click();
  await expect(page.getByRole('status')).toContainText('Draft saved; it waits for approval');
  const draft = backend.db.rows('drafts').find((row) => row.lead_id === IDS.leads.arava);
  expect(draft).toMatchObject({ kind: 'first_approach', status: 'pending', channel: 'email', contact_id: 5 });
  expect(String(draft?.content)).toContain('reply "remove"');
});

it('a blocked draft shows why and cannot be approved', async ({ page }) => {
  await page.goto('/outreach');
  await page.getByRole('radio', { name: 'Everyone' }).click();
  await drafts(page, 'Drafts to approve').getByRole('option', { name: /Sharon Medical/ }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Noa Bar' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Before approving' })).toContainText('needs attention: Not on the do-not-contact list');
  await expect(page.getByRole('button', { name: /^Approve/ })).toBeDisabled();
});

it('approves a draft and marks it as sent', async ({ page, backend }) => {
  await page.goto('/outreach');
  await expect(page.getByRole('heading', { level: 2, name: 'Maya Katz' })).toBeVisible();
  await page.getByRole('button', { name: /^Approve/ }).click();
  await expect(page.getByRole('status')).toContainText('Approved the draft to Maya Katz');
  expect(backend.db.get('drafts', IDS.drafts.hermonPending).status).toBe('approved');
  await page.getByRole('radio', { name: /To send/ }).click();
  await drafts(page, 'Drafts to send').getByRole('option', { name: /Hermon Analytics/ }).click();
  await expect(page.getByRole('link', { name: /Open in e-mail|Open e-mail|mail/i })).toHaveAttribute('href', /^mailto:maya@hermon\.example/);
  await page.getByRole('button', { name: /^Mark as sent/ }).click();
  const confirm = page.getByRole('dialog');
  if (await confirm.isVisible()) await confirm.getByRole('button', { name: /Mark as sent/ }).click();
  await expect(page.getByRole('status')).toContainText('Marked as sent to Maya Katz');
  expect(backend.db.get('drafts', IDS.drafts.hermonPending)).toMatchObject({ status: 'sent', sent_by: backend.db.me });
});

it('lists the follow-ups that are due, and writes one', async ({ page, backend }) => {
  await page.goto('/outreach');
  await page.getByRole('radio', { name: /Follow-ups due/ }).click();
  await expect(page).toHaveURL(/view=followups/);
  const due = page.getByRole('listbox');
  await expect(due.getByRole('option', { name: /Itai Golan/ })).toBeVisible();
  await page.getByRole('button', { name: /^Write the follow-up/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Save the draft' }).click();
  await expect(page.getByRole('status')).toContainText('Draft saved; it waits for approval');
  expect(backend.db.rows('drafts').find((row) => row.kind === 'approach_followup')).toMatchObject({ contact_id: 6, status: 'pending' });
});


it('a link to a colleague’s draft opens that draft, not the first of mine', async ({ page }) => {
  await page.goto(`/outreach?view=approve&draft=${IDS.drafts.sharonBlocked}`);
  await expect(page.getByRole('heading', { level: 2, name: 'Noa Bar' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Everyone' })).toBeChecked();
});
