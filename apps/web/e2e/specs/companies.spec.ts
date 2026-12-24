// The companies board: groups by status, a status change through the gate (which creates the lead of a company that
// has none), an inline next step, the side panel, and several companies changed at once.
import type { Page } from '@playwright/test';
import { expect, open, test } from '../fixtures.ts';
import { DANA, IDS } from '../fake/seed.ts';

test.beforeEach(async ({ page }) => {
  await open(page, '/companies', 'Companies');
  await expect(page.getByRole('button', { name: 'Arava Agritech', exact: true })).toBeVisible();
});

const section = (page: Page, title: string) =>
  page.locator('section').filter({ has: page.getByRole('button', { name: title, exact: true }) });

test('groups the companies by status, closed ones included', async ({ page }) => {
  await expect(section(page, 'E-mail sent').getByRole('button', { name: 'Arava Agritech', exact: true })).toBeVisible();
  await expect(section(page, 'Reminder sent').getByRole('button', { name: 'Sharon Medical', exact: true })).toBeVisible();
  await expect(section(page, 'Not interested').getByRole('button', { name: 'Yarden Irrigation', exact: true })).toBeVisible();
  await expect(section(page, 'No lead').getByRole('button', { name: 'Tabor Labs', exact: true })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Hide closed' }).check();
  await expect(page.getByRole('button', { name: 'Yarden Irrigation', exact: true })).toBeHidden();
});

test('sets the status of a company without a lead: the gate creates it and logs the approach', async ({ page, backend }) => {
  const row = page.getByRole('row', { name: /Tabor Labs/ });
  await row.getByRole('button', { name: 'Status: No lead' }).click();
  await page.getByRole('listbox', { name: 'Status of Tabor Labs' }).getByRole('option', { name: 'LinkedIn message sent' }).click();
  await expect(section(page, 'LinkedIn message sent').getByRole('button', { name: 'Tabor Labs', exact: true })).toBeVisible();
  const lead = backend.db.rows('leads').find((item) => item.company_id === IDS.companies.tabor);
  expect(lead).toMatchObject({ status: 'open', stage: 'approach', approach_step: 'linkedin_sent' });
  expect(backend.db.rows('activities').find((item) => item.company_id === IDS.companies.tabor)).toMatchObject({ direction: 'outbound', channel: 'linkedin' });
});

test('writes a next step in place and opens the side panel to finish it', async ({ page, backend }) => {
  const row = page.getByRole('row', { name: /Kinneret Pumps/ });
  await row.getByRole('button', { name: /Next step of Kinneret Pumps/ }).click();
  await row.getByRole('textbox', { name: 'Next step of Kinneret Pumps' }).fill('Ask again after the summer');
  await row.getByRole('textbox', { name: 'Next step of Kinneret Pumps' }).press('Enter');
  await expect(row.getByRole('button', { name: /Ask again after the summer/ })).toBeVisible();
  expect(backend.db.rows('tasks').find((task) => task.company_id === IDS.companies.kinneret)).toMatchObject({
    description: 'Ask again after the summer', assignee_id: DANA.id, lead_id: IDS.leads.kinneret, done: false,
  });

  await row.getByRole('button', { name: 'Kinneret Pumps', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Kinneret Pumps' });
  await panel.getByLabel('Notes', { exact: true }).fill('Met at the water expo.');
  await panel.getByLabel('Original reason for disqualification').click();
  await expect.poll(() => backend.db.get('companies', IDS.companies.kinneret).notes).toBe('Met at the water expo.');
  await panel.getByRole('button', { name: 'Mark done' }).click();
  await expect(page.getByRole('status')).toContainText('The next step was marked done');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('changes the owner of several companies at once', async ({ page, backend }) => {
  await page.getByRole('checkbox', { name: 'Select Ayalon Sensors' }).check();
  await page.getByRole('checkbox', { name: 'Select Tabor Labs' }).check();
  const bar = page.getByRole('toolbar', { name: 'Change the selected companies' });
  await expect(bar).toContainText('2 selected');
  await bar.getByRole('button', { name: 'Set owner' }).click();
  await page.getByRole('listbox', { name: 'Set owner' }).getByRole('option', { name: 'Dana Mizrahi' }).click();
  await expect(page.getByRole('status')).toContainText('2 companies updated');
  expect(backend.db.get('companies', IDS.companies.ayalon).outreach_owner_id).toBe(DANA.id);
  expect(backend.db.get('companies', IDS.companies.tabor).outreach_owner_id).toBe(DANA.id);
});

test('reopens a closed company from its status: the closing is cleared and the e-mail is logged', async ({ page, backend }) => {
  const row = page.getByRole('row', { name: /Yarden Irrigation/ });
  await row.getByRole('button', { name: 'Status: Not interested' }).click();
  await page.getByRole('listbox', { name: 'Status of Yarden Irrigation' }).getByRole('option', { name: 'E-mail sent' }).click();
  await expect(section(page, 'E-mail sent').getByRole('button', { name: 'Yarden Irrigation', exact: true })).toBeVisible();
  await expect.poll(() => backend.db.get('leads', IDS.leads.yarden).status).toBe('open');
  expect(backend.db.get('leads', IDS.leads.yarden)).toMatchObject({
    stage: 'approach', approach_step: 'email_sent', close_reason: null, close_note: null, closed_at: null,
  });
  expect(backend.db.rows('activities').filter((item) => item.lead_id === IDS.leads.yarden)).toMatchObject([
    { channel: 'email', direction: 'outbound', summary: 'Email sent (set on the board)' },
  ]);
});

test('on a 1440px screen the work columns fit beside the sidebar, without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const board = page.getByRole('region', { name: 'Companies board' });
  const right = async (name: string) => {
    const box = await section(page, 'E-mail sent').getByRole('columnheader', { name, exact: true }).boundingBox();
    return (box?.x ?? 0) + (box?.width ?? 0);
  };
  const edge = await board.boundingBox();
  expect(await right('Approach again')).toBeLessThanOrEqual((edge?.x ?? 0) + (edge?.width ?? 0));
});

test('on a phone the toolbar wraps, so the owner filter and "hide closed" stay in reach', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole('combobox', { name: 'Owner' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('checkbox', { name: 'Hide closed' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('checkbox', { name: 'Hide closed' }).check();
  await expect(page.getByRole('button', { name: 'Yarden Irrigation', exact: true })).toBeHidden();
});

test('a status list opened right after the board scrolled stays open', async ({ page }) => {
  // A scroll event is delivered a frame after the scroll itself. A click in between (a fast hand, or a test runner
  // that scrolls the row into view and clicks) must not have its list closed by that late event.
  const opened = await page.evaluate(async () => {
    const button = document.querySelector<HTMLElement>('tr[data-company] button[aria-label="Status: No lead"]');
    let box: HTMLElement | null = button;
    while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement;
    if (!button || !box) return 'no scrolling board';
    box.scrollTop += 40;
    button.click();
    await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); });
    return button.getAttribute('aria-expanded');
  });
  expect(opened).toBe('true');
  await expect(page.getByRole('listbox')).toBeVisible();
});

test('a company marked as a fund is told apart on the board, on the lead flow and in the reports', async ({ page, backend }) => {
  await page.getByRole('button', { name: 'Galil Foods', exact: true }).click();
  await page.getByRole('complementary', { name: 'Galil Foods' }).getByRole('combobox', { name: 'Company or fund' }).selectOption('Fund');
  await expect(page.getByRole('row', { name: /Galil Foods/ }).getByText('Fund', { exact: true })).toBeVisible();
  expect(backend.db.rows('companies').find((company) => company.id === IDS.companies.galil)).toMatchObject({ kind: 'fund' });
  await page.getByRole('radio', { name: 'Funds' }).click();
  await expect(page.getByRole('button', { name: 'Galil Foods', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Arava Agritech', exact: true })).toBeHidden();

  await open(page, '/flow?needs=all&kind=fund', 'Lead flow');
  await expect(page.getByRole('row', { name: /Galil Foods/ }).getByText('Fund', { exact: true })).toBeVisible();
  await expect(page.getByText('Arava Agritech')).toBeHidden();

  await open(page, '/reports', 'Reports');
  await page.getByRole('radio', { name: 'Funds' }).click();
  await expect(page.getByRole('link', { name: /Open now.*1 lead/ })).toBeVisible();
});
