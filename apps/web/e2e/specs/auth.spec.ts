// Sign-in: the sign-in page when signed out, the Google round trip, refusals, and signing out.
import { expect, test } from '../fixtures.ts';
import { SHIR } from '../fake/seed.ts';

test.describe('signed out', () => {
  test.use({ backendOptions: { signedIn: false } });

  test('every address shows the sign-in page, and Google signs the person in', async ({ page }) => {
    await page.goto('/flow');
    await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
    await expect(page.getByText('Only e-mail addresses on the YMT list can sign in.')).toBeVisible();
    await page.getByRole('button', { name: 'Sign in with Google' }).click();
    await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening), Shir Cohen/ })).toBeVisible();
  });

  test('the sign-in page switches language', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'עברית' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('button', { name: 'English' })).toBeVisible();
  });
});

test.describe('refused by the allow-list', () => {
  test.use({ backendOptions: { signedIn: false, googleRefusal: 'This e-mail address is not on the YMT allow-list.' } });

  test('Google comes back with the reason, shown on the sign-in page and removed from the address', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Sign in with Google' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Sign-in' })).toContainText('Sign-in failed: This e-mail address is not on the YMT allow-list.');
    await expect(page).not.toHaveURL(/error_description/);
  });
});

test.describe('signed in with an account that is not on the list', () => {
  test.use({ seed: { change: (seed) => { seed.tables.profiles = seed.tables.profiles?.filter((row) => row.id !== SHIR.id); } } });

  test('stays on the sign-in page with the not-on-the-list message', async ({ page }) => {
    await page.goto('/today');
    await expect(page.getByRole('alert').filter({ hasText: 'Google account' })).toContainText('This Google account is not on the YMT list.');
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  });
});

test('signing out returns to the sign-in page and stays there after a reload', async ({ page }) => {
  await page.goto('/today');
  await page.getByRole('button', { name: 'Shir Cohen: your account' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
});
