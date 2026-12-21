// Reports (all three tabs), the outreach settings, and the page where a person approves or denies an agent's sign-in.
import { expect, test } from '../fixtures.ts';

test('reports open on the pipeline: what is open, what went quiet, and where it comes from', async ({ page }) => {
  await page.goto('/reports');
  const pipeline = page.getByRole('tabpanel', { name: 'Pipeline' });
  await expect(pipeline.getByRole('link', { name: /Open now/ })).toHaveAttribute('href', '/flow?needs=all');
  await expect(pipeline.getByRole('table', { name: 'Won by month' })).toContainText('US$30,000 · 1 client');
  const where = pipeline.getByRole('table', { name: 'Where the business comes from' });
  await expect(where.getByRole('row', { name: /Japan/ })).toContainText('US$45k');
  await pipeline.getByRole('radio', { name: 'Owner' }).click();
  await expect(where.getByRole('row', { name: /Dana Mizrahi/ })).toContainText('US$45k');
  await pipeline.getByRole('radio', { name: 'Mine' }).click();
  await expect(where.getByRole('row', { name: /Dana Mizrahi/ })).toHaveCount(0);
  await expect(pipeline.getByRole('list', { name: 'Gone quiet' })).toHaveCount(0);
  await pipeline.getByRole('radio', { name: 'Everyone' }).click();
  await pipeline.getByRole('list', { name: 'Gone quiet' }).getByRole('link', { name: /A hospital supplier in Japan/ }).click();
  await expect(page).toHaveURL(/\/leads\/5$/);
});

test('reports show research and outreach', async ({ page }) => {
  await page.goto('/reports?tab=research');
  const research = page.getByRole('tabpanel', { name: 'Research' });
  await expect(research.getByRole('row', { name: /INWATER · Water technology for India/ })).toBeVisible();
  await expect(research.getByRole('link', { name: /Waiting for review 3/ })).toHaveAttribute('href', '/review');
  await page.getByRole('radio', { name: 'Last 90 days' }).click();
  await expect(research).toContainText('16/09/2026 – 14/12/2026');
  await page.getByRole('tab', { name: 'Outreach' }).click();
  await expect(page).toHaveURL(/tab=outreach/);
  const outreach = page.getByRole('tabpanel', { name: 'Outreach' });
  await expect(outreach.getByRole('table', { name: 'Outreach per owner and template' })).toBeVisible();
  await expect(outreach.getByRole('row', { name: /Shir Cohen/ })).toBeVisible();
});

test('saves the outreach settings', async ({ page, backend }) => {
  await page.goto('/settings/outreach');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await page.getByLabel('A follow-up is due after (days)').fill('7');
  await page.getByRole('textbox', { name: 'Countries cleared for outreach' }).fill('Japan');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Remove India' }).click();
  await save.click();
  await expect(page.getByRole('status')).toContainText('Outreach settings saved');
  const setting = (key: string) => backend.db.rows('settings').find((row) => row.key === key)?.value;
  expect(setting('followup_after_days')).toBe('7');
  expect(JSON.parse(String(setting('outreach_cleared_countries')))).toEqual(['Israel', 'Japan']);
  await expect(save).toBeDisabled();
});

const CONSENT = {
  authorizationId: 'auth-e2e-1', clientName: 'Claude', clientUri: 'https://claude.ai.test',
  redirectUri: 'https://agent.e2e.test/callback', approveUrl: 'https://agent.e2e.test/callback?code=ok', denyUrl: 'https://agent.e2e.test/callback?error=access_denied',
};

test.describe('an agent asks to sign in as the person', () => {
  test.use({ backendOptions: { consent: CONSENT } });

  for (const [choice, landing] of [['Approve', 'code=ok'], ['Deny', 'error=access_denied']] as const) {
    test(`${choice} returns to the agent`, async ({ page }) => {
      await page.route('https://agent.e2e.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Agent</title><h1>Back at the agent</h1>' }));
      await page.goto(`/oauth/consent?authorization_id=${CONSENT.authorizationId}`);
      await expect(page.getByRole('heading', { level: 1, name: 'Claude asks to work in the YMT CRM as you' })).toBeVisible();
      await page.getByRole('button', { name: choice, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(landing));
      await expect(page.getByRole('heading', { name: 'Back at the agent' })).toBeVisible();
    });
  }
});
