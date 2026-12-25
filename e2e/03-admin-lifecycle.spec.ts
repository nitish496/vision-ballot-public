import { test, expect, type Page } from '@playwright/test';
import { loginAsAdmin, queueDialogs } from './helpers';

// Runs before 04/05 — this suite assumes a clean `npm run db:reset` state
// with no election yet started for the seeded constituency (see backend
// db:seed — it seeds users/booths/candidates/voters but no election row).
//
// Logs in ONCE for the whole file and reuses that session across tests,
// rather than one fresh login per test — partly for speed, but mainly
// because the backend's login rate limiter (added in the backend hardening
// pass — 20 attempts / 15 min) is real and this suite should respect it the
// way any well-behaved client would, not hammer it and call the resulting
// 429 a bug.
test.describe.serial('admin-control-center.html — election lifecycle', () => {
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    page = await (await browser.newContext()).newPage();
    await loginAsAdmin(page);
  });
  test.afterAll(async () => {
    await page.close();
  });

  // `page` is shared across every test in this file — drop whatever dialog
  // listener the previous test attached instead of letting them stack up
  // (a stacked listener causes "Cannot accept dialog which is already
  // handled" on the next prompt/confirm/alert).
  test.beforeEach(() => {
    page.removeAllListeners('dialog');
  });

  test('dashboard loads with no election yet, and shows the real constituency name (regression: used to render a raw UUID)', async () => {
    await expect(page.locator('#constituency-name')).toHaveText('Vijayawada Central');
    await expect(page.locator('#election-status-badge')).toContainText(/No Election Yet/);
    await expect(page.locator('#election-controls')).toContainText('Start Election');
  });

  test('"Start Election" button really starts one on the backend', async () => {
    queueDialogs(page, ['E2E Test Election']);
    await page.click('button:has-text("Start Election")');
    await expect(page.locator('#election-status-badge')).toContainText('Election in Progress', { timeout: 5000 });
    // Controls should now offer Close + Reset instead of Start.
    await expect(page.locator('#election-controls')).toContainText('Close Election');
    await expect(page.locator('#election-controls')).toContainText('Reset Demo');

    const res = await page.request.get('http://localhost:5000/api/election/status', {
      headers: { Authorization: `Bearer ${await tokenFromSession(page)}` },
    });
    const body = await res.json();
    expect(body.data.status).toBe('IN_PROGRESS');
    expect(body.data.name).toBe('E2E Test Election');
  });

  test('the pre-seeded "Printer out of ink" query is visible and its Resolve button really resolves it', async () => {
    await expect(page.locator('#query-list')).toContainText('Printer out of ink', { timeout: 5000 });
    queueDialogs(page, ['Replaced the printer cartridge.']);
    const row = page.locator('#query-list > div', { hasText: 'Printer out of ink' });
    await row.locator('button:has-text("Resolve")').click();
    await expect(row.locator('span:has-text("Resolved")')).toBeVisible({ timeout: 5000 });
  });

  test('booth roll-up table renders all 3 seeded booths with real codes', async () => {
    await expect(page.locator('#booth-count')).toContainText('3 booths');
    for (const code of ['VB-101', 'VB-102', 'VB-103']) {
      await expect(page.locator('#booth-table-body')).toContainText(code);
    }
  });

  test('logout button clears the session and returns to sign-in', async () => {
    page.on('dialog', (d) => d.accept());
    await page.click('#btn-logout');
    await expect(page).toHaveURL(/officer-auth\.html/);
    const session = await page.evaluate(() => sessionStorage.getItem('voteguard.session'));
    expect(session).toBeNull();
  });
});

async function tokenFromSession(page: import('@playwright/test').Page) {
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('voteguard.session') || 'null'));
  return session.token;
}
