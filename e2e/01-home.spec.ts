import { test, expect } from '@playwright/test';

// Public landing page — no login required. Every nav link and every
// on-page CTA should land somewhere real; nothing should 404 or dead-end.
test.describe('home.html', () => {
  test('top nav links all resolve to real pages, not a 404 (protected pages correctly bounce an unauthenticated visitor to sign-in instead)', async ({ page }) => {
    await page.goto('/home.html');
    await expect(page).toHaveTitle(/VoteGuard/);

    // officer-booth-dashboard / admin-control-center / live-results all
    // require a session, so clicking them from a logged-out home page is
    // expected to redirect to sign-in — that redirect is itself the correct
    // behavior under test (verified again, explicitly, elsewhere per page).
    // about-hardware.html is the one nav target with no auth gate.
    const navTargets: [string, string, RegExp][] = [
      ['a[href="officer-booth-dashboard.html"]', 'officer-booth-dashboard.html', /officer-auth\.html/],
      ['a[href="admin-control-center.html"]', 'admin-control-center.html', /officer-auth\.html/],
      ['a[href="live-results.html"]', 'live-results.html', /officer-auth\.html/],
      ['a[href="about-hardware.html"]', 'about-hardware.html', /about-hardware\.html/],
    ];
    for (const [selector, , expectedFinalUrl] of navTargets) {
      await page.goto('/home.html');
      await page.click(`header nav ${selector}`);
      await expect(page).toHaveURL(expectedFinalUrl, { timeout: 5000 });
      // None of these pages should ever 404 — confirm real content rendered,
      // not the zero-dep static server's plain-text 404 page.
      await expect(page.locator('body')).not.toContainText('Not found:');
    }
  });

  test('"Try the Voting Demo" CTA goes to sign-in', async ({ page }) => {
    await page.goto('/home.html');
    await page.click('a:has-text("Try the Voting Demo")');
    await expect(page).toHaveURL(/officer-auth\.html/);
  });

  test('"See How It Works" jumps to the in-page section', async ({ page }) => {
    await page.goto('/home.html');
    await page.click('a:has-text("See How It Works")');
    await expect(page).toHaveURL(/#how-it-works$/);
    await expect(page.locator('#how-it-works')).toBeVisible();
  });

  test('header "Officer / Admin Sign-In" link works (regression: used to be a dead Lock Session button)', async ({ page }) => {
    await page.goto('/home.html');
    await page.click('header a:has-text("Officer / Admin Sign-In")');
    await expect(page).toHaveURL(/officer-auth\.html/);
  });

  test('"About Us" footer link jumps to the about-VoteGuard section', async ({ page }) => {
    await page.goto('/home.html');
    await page.click('footer a:has-text("About Us")');
    await expect(page).toHaveURL(/#about-voteguard$/);
    await expect(page.locator('#about-voteguard')).toBeVisible();
  });
});
