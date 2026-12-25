import { test, expect, type Page } from '@playwright/test';
import { loginAsOfficer, queueDialogs } from './helpers';

// Depends on 03-admin-lifecycle having started an election first (same
// shared dev DB, tests run serially — see playwright.config.ts workers:1).
//
// Logs in ONCE for the whole file and reuses that session/page, rather than
// one fresh login per test (see the note in 03-admin-lifecycle.spec.ts —
// the backend's real login rate limiter doesn't get a pass just because
// this is a test suite).
test.describe.serial('officer-booth-dashboard.html', () => {
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    page = await (await browser.newContext()).newPage();
    await loginAsOfficer(page);
  });
  test.afterAll(async () => {
    await page.close();
  });

  // Since `page` is shared, each test starts clean by dropping whatever
  // dialog listener the previous test attached instead of stacking them up.
  test.beforeEach(() => {
    page.removeAllListeners('dialog');
  });

  test('officer name/booth appear in the header from the real session, not a placeholder', async () => {
    await expect(page.locator('#officer-name')).toHaveText('Demo Booth Officer');
    await expect(page.locator('#officer-meta')).toContainText('VB-101');
    await expect(page.locator('#booth-name')).toContainText('VB-101');
  });

  test('"Look Up Voter Status" button returns real voter data and never reveals a candidate choice', async () => {
    let alertText = '';
    page.on('dialog', async (d) => {
      if (d.type() === 'prompt') await d.accept('VG-0001');
      else {
        alertText = d.message();
        await d.accept();
      }
    });
    await page.click('#btn-lookup-voter');
    await expect.poll(() => alertText).toContain('Demo Voter One');
    expect(alertText.toLowerCase()).not.toContain('candidate');
  });

  test('"Look Up Voter Status" cleanly reports an unknown voter ID instead of a crash', async () => {
    let alertText = '';
    page.on('dialog', async (d) => {
      if (d.type() === 'prompt') await d.accept('VG-9999');
      else {
        alertText = d.message();
        await d.accept();
      }
    });
    await page.click('#btn-lookup-voter');
    await expect.poll(() => alertText).toContain('No voter found');
  });

  test('"View Verified Candidates" shows the real seeded candidates (regression: used to show a fabricated fake slate)', async () => {
    let alertText = '';
    page.on('dialog', async (d) => { alertText = d.message(); await d.accept(); });
    await page.click('#btn-view-candidates');
    await expect.poll(() => alertText).toContain('Ananya Rao');
    expect(alertText).toContain('Vikram Sen');
    expect(alertText).toContain('Priya Nair');
    expect(alertText).toContain('Farhan Ali');
    // The old fake alert used to name these people instead — confirm they're gone.
    expect(alertText).not.toContain('A. Sharma');
    expect(alertText).not.toContain('Sector Magistrate');
  });

  test('"Raise Query / Report Issue" button really creates a query via the API (regression: used to just show a canned success alert)', async () => {
    const answers = ['E2E test issue', 'Raised by the automated button-test suite.'];
    let i = 0;
    let alertText = '';
    page.on('dialog', async (d) => {
      if (d.type() === 'prompt') await d.accept(answers[i++] ?? '');
      else { alertText = d.message(); await d.accept(); }
    });
    await page.click('#btn-raise-query');
    await expect.poll(() => alertText).toContain('Query raised');
    await expect(page.locator('#query-list')).toContainText('E2E test issue', { timeout: 5000 });
  });

  test('the officer can resolve their own just-raised query, scoped correctly', async () => {
    await expect(page.locator('#query-list')).toContainText('E2E test issue', { timeout: 5000 });
    queueDialogs(page, ['Confirmed resolved by the test suite.']);
    const row = page.locator('#query-list > div', { hasText: 'E2E test issue' });
    await row.locator('button:has-text("Resolve")').click();
    await expect(row.locator('span:has-text("Resolved")')).toBeVisible({ timeout: 5000 });
  });

  test('a raised query containing an HTML/script payload renders as literal text, not executable markup (XSS regression)', async () => {
    const answers = ['<img src=x onerror="window.__xss__=true">', '<script>window.__xss2__=true</script>'];
    let i = 0;
    page.on('dialog', async (d) => {
      if (d.type() === 'prompt') { await d.accept(answers[i++] ?? ''); }
      else { await d.accept(); }
    });
    await page.click('#btn-raise-query');
    await page.waitForTimeout(500);
    await expect(page.locator('#query-list')).toContainText('<img src=x', { timeout: 5000 });
    // If the payload had actually executed as markup instead of text, these
    // globals would be set and/or the <img>/<script> tags would be real DOM
    // nodes rather than visible text.
    const xssRan = await page.evaluate(() => (window as any).__xss__ || (window as any).__xss2__);
    expect(xssRan).toBeFalsy();
    const realImgTagCount = await page.locator('#query-list img').count();
    expect(realImgTagCount).toBe(0);
  });

  test('"START VOTE" runs the full verify -> pick candidate -> cast flow end to end against the real backend', async () => {
    const answers = ['VG-0002', '1']; // voter ID, then candidate #1
    let i = 0;
    const seenAlerts: string[] = [];
    page.on('dialog', async (d) => {
      if (d.type() === 'prompt') { await d.accept(answers[i++] ?? ''); }
      else { seenAlerts.push(d.message()); await d.accept(); }
    });
    const votesBefore = await page.locator('#stat-votes-cast').textContent();
    await page.click('#btn-start-vote');
    await expect.poll(() => seenAlerts.some((a) => a.includes('Vote recorded')), { timeout: 10_000 }).toBe(true);
    await expect(page.locator('#stat-votes-cast')).not.toHaveText(votesBefore ?? '', { timeout: 5000 });
  });

  test('voting again for the same voter is rejected as a duplicate, not silently accepted', async () => {
    const answers = ['VG-0002']; // same voter as the previous test — already voted
    let i = 0;
    const seenAlerts: string[] = [];
    page.on('dialog', async (d) => {
      if (d.type() === 'prompt') { await d.accept(answers[i++] ?? ''); }
      else { seenAlerts.push(d.message()); await d.accept(); }
    });
    await page.click('#btn-start-vote');
    await expect.poll(() => seenAlerts.length > 0, { timeout: 5000 }).toBe(true);
    expect(seenAlerts.join(' ')).toMatch(/already (cast|voted)/i);
  });

  test('logout button clears the session and returns to sign-in', async () => {
    page.on('dialog', (d) => d.accept());
    await page.click('#btn-logout');
    await expect(page).toHaveURL(/officer-auth\.html/);
  });
});
