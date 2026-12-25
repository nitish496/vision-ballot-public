import { test, expect, type Page } from '@playwright/test';
import { loginAsAdmin, loginAsOfficer } from './helpers';
import fs from 'fs';

// Two logins total for this whole file (one officer, one admin), reused
// across tests — see the rate-limiter note in 03-admin-lifecycle.spec.ts.
test.describe.serial('live-results.html + closing the election', () => {
  let officerPage: Page;
  let adminPage: Page;

  test.beforeAll(async ({ browser }) => {
    officerPage = await (await browser.newContext()).newPage();
    await loginAsOfficer(officerPage);
    adminPage = await (await browser.newContext()).newPage();
    await loginAsAdmin(adminPage);
  });
  test.afterAll(async () => {
    await officerPage.close();
    await adminPage.close();
  });

  // Both pages are shared across tests in this file — same reasoning as
  // 03-admin-lifecycle.spec.ts: drop stale dialog listeners between tests.
  test.beforeEach(() => {
    officerPage.removeAllListeners('dialog');
    adminPage.removeAllListeners('dialog');
  });

  test('results page honestly reports "not available" while the election is still in progress', async () => {
    await officerPage.goto('/live-results.html'); // any authenticated role can view results
    await expect(officerPage.locator('#results-status-badge')).toContainText('Not Available', { timeout: 5000 });
  });

  test('an unauthenticated visit to live-results.html bounces to sign-in', async ({ browser }) => {
    const page = await (await browser.newContext()).newPage();
    await page.goto('/live-results.html');
    await expect(page).toHaveURL(/officer-auth\.html/);
    await page.close();
  });

  test('logout button on live-results.html actually logs out (regression: this button used to be completely dead here)', async () => {
    await officerPage.goto('/live-results.html');
    await expect(officerPage.locator('#btn-logout')).toBeVisible();
    officerPage.on('dialog', (d) => d.accept());
    await officerPage.click('#btn-logout');
    await expect(officerPage).toHaveURL(/officer-auth\.html/);
    // This page's officer session is spent — the rest of the suite uses adminPage only.
  });

  test('"Close Election" button really closes it, and a second close is rejected (one-way state machine)', async () => {
    await adminPage.goto('/admin-control-center.html');
    await expect(adminPage.locator('#election-status-badge')).toContainText('Election in Progress', { timeout: 5000 });
    adminPage.on('dialog', (d) => d.accept()); // confirm() for closing
    await adminPage.click('button:has-text("Close Election")');
    await expect(adminPage.locator('#election-status-badge')).toContainText('Election Closed', { timeout: 5000 });
    // Controls should now only offer the dev-only reset, no way to re-close or re-open normally.
    await expect(adminPage.locator('#election-controls')).not.toContainText('Close Election');
    await expect(adminPage.locator('#election-controls')).toContainText(/election closed/i);
  });

  test('results page now shows real, final results with a winner or tie — not fabricated numbers', async () => {
    await adminPage.goto('/live-results.html');
    await expect(adminPage.locator('#results-status-badge')).toContainText('Final', { timeout: 5000 });
    await expect(adminPage.locator('#votes-counted-label')).toContainText(/\d+ votes counted/);
    // The one real vote cast in 04-officer-voting.spec.ts went to whichever
    // candidate was "#1" in that run's alphabetical listing — confirm the
    // bars reflect at least one real candidate name from the seed data and
    // that the total isn't zero.
    const votesCast = await adminPage.locator('#stat-votes-cast').textContent();
    expect(Number(votesCast)).toBeGreaterThan(0);
    const candidateNames = ['Ananya Rao', 'Vikram Sen', 'Priya Nair', 'Farhan Ali'];
    const barsText = await adminPage.locator('#candidate-bars').textContent();
    expect(candidateNames.some((n) => barsText?.includes(n))).toBe(true);
  });

  test('"Download CSV" button downloads a real CSV built from the actual results', async () => {
    await adminPage.goto('/live-results.html');
    await expect(adminPage.locator('#results-status-badge')).toContainText('Final', { timeout: 5000 });
    const [download] = await Promise.all([
      adminPage.waitForEvent('download'),
      adminPage.click('#btn-export-csv'),
    ]);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const content = fs.readFileSync(filePath!, 'utf8');
    expect(content).toContain('Election');
    expect(content).toContain('Winner');
    expect(download.suggestedFilename()).toBe('voteguard-results.csv');
  });

  test('"Download PDF" button downloads a real, non-empty PDF', async () => {
    await adminPage.goto('/live-results.html');
    await expect(adminPage.locator('#results-status-badge')).toContainText('Final', { timeout: 5000 });
    const [download] = await Promise.all([
      adminPage.waitForEvent('download'),
      adminPage.click('#btn-export-pdf'),
    ]);
    const filePath = await download.path();
    const stat = fs.statSync(filePath!);
    expect(stat.size).toBeGreaterThan(500); // a real rendered PDF, not an empty stub
    const header = fs.readFileSync(filePath!).subarray(0, 5).toString();
    expect(header).toBe('%PDF-');
    expect(download.suggestedFilename()).toBe('voteguard-results.pdf');
  });

  test('"Reset Demo (dev only)" button really wipes votes and reopens a fresh election', async () => {
    await adminPage.goto('/admin-control-center.html');
    adminPage.on('dialog', (d) => d.accept());
    await adminPage.click('button:has-text("Reset Demo")');
    await expect(adminPage.locator('#election-status-badge')).toContainText(/Not Started|No Election Yet/i, { timeout: 5000 });
    await expect(adminPage.locator('#turnout-fraction')).toContainText('0 /', { timeout: 5000 });
  });
});
