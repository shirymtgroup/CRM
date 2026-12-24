// Call preparation: the tool opens in its closed frame with what the CRM knows, saves as it is used, and its summary
// goes to the timeline. The tool here is a small stand-in that speaks the same messages as the real one.
import { expect, test } from '../fixtures.ts';
import { IDS } from '../fake/seed.ts';

const FRAME = 'iframe[title^="Call tool"]';

test('prepares a call from a lead, saves what is written and puts the summary on the timeline', async ({ page, backend }) => {
  await page.goto(`/leads/${IDS.leads.arava}`);
  await page.getByRole('button', { name: 'Add' }).first().click();
  await page.getByRole('menuitem', { name: 'Call preparation' }).click();
  await expect(page).toHaveURL(/\/calls\/\d+$/);
  const tool = page.frameLocator(FRAME);
  await expect(tool.getByRole('heading', { name: 'Arava Agritech' })).toBeVisible();
  await tool.getByRole('textbox', { name: 'Answer' }).fill('Two people know the process');
  await expect.poll(() => backend.db.rows('call_preps')).toMatchObject([
    { company_id: IDS.companies.arava, lead_id: IDS.leads.arava, state: { company: 'Arava Agritech', answer: 'Two people know the process' } }]);

  await tool.getByRole('button', { name: 'Save the summary' }).click();
  await expect(tool.getByText('Kept: saved')).toBeVisible();
  await expect.poll(() => backend.db.rows('activities').at(-1)).toMatchObject({
    company_id: IDS.companies.arava, lead_id: IDS.leads.arava, channel: 'phone', summary: 'Summary: Two people know the process' });
  await expect.poll(() => backend.db.rows('call_preps')[0]?.summarised_at).toBeTruthy();

  await page.reload();
  await expect(tool.getByRole('textbox', { name: 'Answer' })).toHaveValue('Two people know the process');
  await page.getByRole('link', { name: 'Call preparation' }).first().click();
  await expect(page.getByText(/^Summarised/)).toBeVisible();
});

test('the card and the preparation follow each other: a phone call ahead opens as one, and its summary waits for it', async ({ page, backend }) => {
  await page.goto(`/meetings?meeting=${IDS.meetings.hermonNext}`);
  await page.locator('a[href^="/calls/meeting/"]').click();
  await expect(page).toHaveURL(/\/calls\/\d+$/);
  const tool = page.frameLocator(FRAME);
  await expect(tool.getByTestId('mode')).toHaveText('phone');
  await expect(page.getByRole('link', { name: /^Phone call/ })).toBeVisible();
  expect(backend.db.rows('call_preps')).toMatchObject([{ meeting_id: IDS.meetings.hermonNext, lead_id: 6 }]);
  // The call is in two days, so a summary today is an entry on the timeline and the meeting stays on the card.
  await tool.getByLabel('Agreed').selectOption('material');
  await tool.getByRole('button', { name: 'Save the summary' }).click();
  await expect(tool.getByText('Kept: saved')).toBeVisible();
  expect(backend.db.get('meetings', IDS.meetings.hermonNext)).toMatchObject({ status: 'scheduled' });
  const dialog = page.getByRole('dialog', { name: 'New task' });
  await expect(dialog.getByRole('textbox', { name: /Task|Description|What/ }).first()).toBeVisible();
  await dialog.getByRole('button', { name: /^(Add|Create)/ }).click();
  await expect.poll(() => backend.db.rows('tasks').at(-1)).toMatchObject({ description: 'Send material to Hermon Analytics and call again', lead_id: 6, due_date: '2026-12-15' });
});

test('the summary of a meeting that took place closes it on the card, and the next meeting is booked from there', async ({ page, backend }) => {
  await page.goto('/leads/7');
  await page.locator('a[href^="/calls/meeting/"]').click();
  const tool = page.frameLocator(FRAME);
  await expect(tool.getByTestId('mode')).toHaveText('video');
  await tool.getByRole('textbox', { name: 'Answer' }).fill('They want a pilot');
  await tool.getByLabel('Agreed').selectOption('booked');
  await tool.getByRole('button', { name: 'Save the summary' }).click();
  await expect.poll(() => backend.db.get('meetings', IDS.meetings.golanPast)).toMatchObject({ status: 'done', summary: 'Summary: They want a pilot' });
  await expect.poll(() => backend.db.rows('call_preps')[0]?.summarised_at).toBeTruthy();
  const dialog = page.getByRole('dialog', { name: 'Schedule a meeting' });
  await expect(dialog.getByRole('radio', { name: 'In person' })).toBeChecked();
  await expect(dialog.getByLabel(/^Date/)).toHaveValue('2026-12-28');
  await dialog.getByRole('button', { name: 'Schedule' }).click();
  await expect.poll(() => backend.db.rows('meetings').at(-1)).toMatchObject({ lead_id: 7, kind: 'in_person', scheduled_at: '2026-12-28T08:00:00.000Z', status: 'scheduled' });
});

test('a call that ended as no fit points at closing the lead, and closes nothing by itself', async ({ page, backend }) => {
  await page.goto('/leads/7');
  await page.locator('a[href^="/calls/meeting/"]').click();
  const tool = page.frameLocator(FRAME);
  await expect(tool.getByTestId('mode')).toHaveText('video');
  await tool.getByLabel('Agreed').selectOption('no_fit');
  await tool.getByRole('button', { name: 'Save the summary' }).click();
  await page.getByRole('link', { name: 'Close it on the lead page' }).click();
  await expect(page).toHaveURL(/\/leads\/7$/);
  expect(backend.db.get('leads', 7)).toMatchObject({ status: 'open' });
});

test('a meeting that does not exist has no preparation', async ({ page, backend }) => {
  await page.goto('/calls/meeting/999');
  await expect(page.getByRole('link', { name: 'All call preparations' })).toBeVisible();
  expect(backend.db.rows('call_preps')).toHaveLength(0);
});

test('the tool is closed off: no session, no storage, no way to the network', async ({ page, allowConsole }) => {
  void allowConsole;
  await page.goto('/calls?new=1');
  const dialog = page.getByRole('dialog', { name: 'Prepare a call' });
  await dialog.getByRole('textbox', { name: /Company/ }).fill('kinneret');
  await dialog.getByRole('button', { name: 'Kinneret Pumps' }).click();
  await dialog.getByRole('button', { name: 'Start preparing' }).click();
  const tool = page.frameLocator(FRAME);
  await expect(tool.getByRole('heading', { name: 'Kinneret Pumps' })).toBeVisible();
  await expect(tool.getByTestId('storage')).toHaveText('closed');
  await expect(tool.getByTestId('parent')).toHaveText('closed');
});

test.describe('network', () => {
  test.use({ allowConsole: [/Content Security Policy|Refused to connect|violates/] });
  test('a tool that calls out is refused', async ({ page }) => {
    await page.goto(`/companies/${IDS.companies.arava}`);
    await page.getByRole('button', { name: 'Add' }).first().click();
    await page.getByRole('menuitem', { name: 'Call preparation' }).click();
    const tool = page.frameLocator(FRAME);
    await tool.getByRole('button', { name: 'Call out' }).click();
    await expect(tool.getByTestId('network')).toHaveText('closed');
  });
});
