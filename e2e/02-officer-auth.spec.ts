import { test, expect } from '@playwright/test';
import { queueDialogs } from './helpers';

test.describe('officer-auth.html', () => {
  test.beforeEach(async ({ page }) => {
    // Each test logs in fresh — clear any session from a previous test.
    await page.goto('/officer-auth.html');
    await page.evaluate(() => sessionStorage.clear());
    await page.goto('/officer-auth.html');
  });

  test('role toggle buttons swap the prefilled demo credentials', async ({ page }) => {
    await expect(page.locator('#officer-id-input')).toHaveValue('officer01');
    await expect(page.locator('#security-pwd-input')).toHaveValue('Officer@123');

    await page.click('#role-admin');
    await expect(page.locator('#officer-id-input')).toHaveValue('admin01');
    await expect(page.locator('#security-pwd-input')).toHaveValue('Admin@123');
    // Selected-state styling actually swaps too, not just the values.
    await expect(page.locator('#role-admin')).toHaveClass(/border-2 border-primary/);
    await expect(page.locator('#role-officer')).not.toHaveClass(/border-2 border-primary/);

    await page.click('#role-officer');
    await expect(page.locator('#officer-id-input')).toHaveValue('officer01');
    await expect(page.locator('#role-officer')).toHaveClass(/border-2 border-primary/);
  });

  test('password visibility toggle button actually toggles the input type', async ({ page }) => {
    const input = page.locator('#security-pwd-input');
    await expect(input).toHaveAttribute('type', 'password');
    await page.click('button[onclick="toggleCleanPassword()"]');
    await expect(input).toHaveAttribute('type', 'text');
    await page.click('button[onclick="toggleCleanPassword()"]');
    await expect(input).toHaveAttribute('type', 'password');
  });

  test('"Check Again" identity-refresh button runs its spinner cycle without throwing (regression: used to depend on the nonstandard global `event`)', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const btn = page.locator('button:has-text("Check Again"), button:has-text("Verifying")');
    await btn.click();
    // The spinner state is only up for 600ms (see refreshIdentity()) — too
    // narrow a window to reliably assert mid-transition, so the meaningful
    // check is what actually regressed: no thrown error, and the button is
    // back to its normal label afterward instead of stuck or broken.
    await expect(btn).toContainText('Check Again', { timeout: 2000 });
    expect(errors).toEqual([]);
  });

  test('"Back to Homepage" link actually goes home (regression: used to be href="#")', async ({ page }) => {
    await page.click('a:has-text("Back to Homepage")');
    await expect(page).toHaveURL(/home\.html/);
  });

  test('wrong password shows an inline error banner, not a crash, and does not log in', async ({ page }) => {
    await page.fill('#security-pwd-input', 'TotallyWrongPassword');
    await page.click('#clean-signin-btn');
    await expect(page.locator('#auth-banner')).toContainText(/invalid/i, { timeout: 5000 });
    await expect(page).toHaveURL(/officer-auth\.html/);
  });

  test('officer sign-in button performs a real login + face-verify and lands on the officer dashboard', async ({ page }) => {
    await page.click('#clean-signin-btn');
    await expect(page.locator('#clean-signin-btn')).toContainText(/Signing In|Verifying Face|Signed In/);
    await page.waitForURL('**/officer-booth-dashboard.html', { timeout: 10_000 });
    const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('voteguard.session') || 'null'));
    expect(session?.user?.role).toBe('BOOTH_OFFICER');
    expect(session?.token).toBeTruthy();
  });

  test('admin sign-in button performs a real login + face-verify and lands on the admin console', async ({ page }) => {
    await page.click('#role-admin');
    await page.click('#clean-signin-btn');
    await page.waitForURL('**/admin-control-center.html', { timeout: 10_000 });
    const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('voteguard.session') || 'null'));
    expect(session?.user?.role).toBe('ADMIN');
  });

  test('an unauthenticated visit to a protected page bounces back to sign-in', async ({ page }) => {
    await page.goto('/admin-control-center.html');
    await expect(page).toHaveURL(/officer-auth\.html/);
  });
});
