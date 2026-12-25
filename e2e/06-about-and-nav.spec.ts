import { test, expect } from '@playwright/test';

test.describe('about-hardware.html + cross-page nav', () => {
  test('loads without needing auth and shows an accurate frontend status (regression: used to claim "In Progress" after the frontend shipped)', async ({ page }) => {
    await page.goto('/about-hardware.html');
    await expect(page.locator('body')).toContainText('Built & Tested');
    await expect(page.locator('body')).not.toContainText('In Progress');
  });

  test('"Officer / Admin Sign-In" link works (regression: used to be a dead Lock Session button with nothing to lock)', async ({ page }) => {
    await page.goto('/about-hardware.html');
    await page.click('a:has-text("Officer / Admin Sign-In")');
    await expect(page).toHaveURL(/officer-auth\.html/);
  });

  for (const page1 of ['home', 'about-hardware']) {
    test(`sidebar/topnav from ${page1}.html reaches every other page with no dead link`, async ({ page }) => {
      await page.goto(`/${page1}.html`);
      const targets = ['home.html', 'officer-booth-dashboard.html', 'admin-control-center.html', 'live-results.html', 'about-hardware.html'];
      for (const target of targets) {
        const href = page.locator(`nav a[href="${target}"], header a[href="${target}"], aside a[href="${target}"]`).first();
        await expect(href).toHaveAttribute('href', target);
      }
    });
  }
});
