const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');

// These tests exercise orchestration with synthetic descriptors, not biometric accuracy.
test('strict login browser gates and recovery (mocked VBFace)', { timeout: 60000 }, async (t) => {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'), env: { ...process.env, FRONTEND_PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let browser;
  try {
    const port = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('exit', code => reject(new Error(`Server exited ${code}`)));
      child.stdout.on('data', s => { const m = String(s).match(/localhost:(\d+)/); if (m) resolve(m[1]); });
    });
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
    const base = `http://localhost:${port}`;
    async function fixture(options = {}) {
      const context = await browser.newContext();
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const calls = { login: 0, config: 0, upload: 0 };
      await context.route('https://**', route => route.abort());
      await context.route('**/health', route => route.fulfill({ json: { service: 'vision-ballot', status: 'ok' } }));
      await context.route('**/vendor/face-api.js', route => route.fulfill({ body: '', contentType: 'text/javascript' }));
      await context.route('**/face/face-core.js', route => route.fulfill({ contentType: 'text/javascript', body: `
        window.faceMock = { cameraFail: ${!!options.cameraFail}, captureFail: false,
          captureThrow: false, modelFail: false, running: false, captures: 0, starts: 0,
          modelsStarted: false, cameraStarted: false, parallel: false };
        window.VBFace = {
          loadModels: async () => {
            faceMock.modelsStarted = true;
            await new Promise(resolve => setTimeout(resolve, 30));
            faceMock.parallel = faceMock.cameraStarted;
            return faceMock.modelFail ? { ok: false, message: 'Models unavailable' } : { ok: true };
          },
          startCamera: async () => {
            faceMock.starts++; faceMock.cameraStarted = true;
            if (faceMock.cameraFail) return { ok: false, message: 'Allow camera access and try Check Again.' };
            faceMock.running = true; return { ok: true };
          },
          cameraRunning: () => faceMock.running,
          stopCamera: () => { faceMock.running = false; },
          captureFromCamera: async () => {
            faceMock.captures++;
            if (faceMock.captureThrow) throw new Error('Capture rejected');
            if (faceMock.captureFail) return { ok: false, message: 'No face found. Try Check Again.' };
            return { ok: true, descriptor: Array(128).fill(0.125) };
          }
        };` }));
      await context.route('**/api/auth/config', async route => {
        calls.config++;
        await route.fulfill({ status: options.configUnavailable ? 503 : 200,
          json: { success: true, data: { faceMode: options.mode || 'strict', enrollmentRequired: options.enrollmentRequired ?? true, localPasswordPreview: !!options.localPasswordPreview } } });
      });
      await context.route('**/api/auth/login', async route => {
        calls.login++;
        const valid = route.request().postDataJSON().password === 'synthetic-test-password';
        await route.fulfill({ status: valid ? 200 : 401, json: valid
          ? { success: true, data: { token: 'password-only', user: { role: options.role || 'BOOTH_OFFICER', name: 'Test account' } } }
          : { success: false, message: 'Invalid credentials' } });
      });
      await context.route('**/api/auth/face-verify', async route => {
        calls.upload++;
        assert.equal(calls.login > 0, true);
        assert.equal(calls.config > 0, true);
        assert.equal(route.request().headers().authorization, 'Bearer password-only');
        assert.deepEqual(route.request().postDataJSON(), { descriptor: Array(128).fill(0.125) });
        const denied = options.faceDenied || options.noEnrollment;
        await route.fulfill({ json: { success: true, data: { verified: !denied, token: denied ? undefined : 'face-verified', message: options.noEnrollment ? 'No face is enrolled for this account yet. An administrator needs to enroll your reference photo before you can sign in with the camera.' : 'Enrolled-face verification failed.' } } });
      });
      // Preserve the redirect and session without running unrelated dashboard code.
      await context.route(/\/(officer-booth-dashboard|admin-control-center|query-console)\.html$/, route =>
        route.fulfill({ body: '<html><body>Landing</body></html>', contentType: 'text/html' }));
      await page.goto(base + '/officer-auth.html');
      async function credentials(password = 'synthetic-test-password') {
        await page.locator('#officer-id-input').fill('synthetic-account');
        await page.locator('#security-pwd-input').fill(password);
      }
      async function consent() { await page.locator('#face-consent').check(); }
      async function submitFailure(pattern) {
        await page.locator('#clean-signin-btn').click();
        await page.waitForFunction(() => !document.getElementById('clean-signin-btn').disabled);
        assert.match(await page.locator('#auth-banner').textContent(), pattern);
        assert.equal(await page.evaluate(() => sessionStorage.getItem('voteguard.session')), null);
        assert.equal(calls.upload, 0);
      }
      async function close() { assert.deepEqual(errors, []); await context.close(); }
      return { page, calls, credentials, consent, submitFailure, close };
    }

    for (const [key, role, landing] of [
      ['officer', 'BOOTH_OFFICER', 'officer-booth-dashboard'],
      ['admin', 'ADMIN', 'admin-control-center'],
      ['deo', 'DISTRICT_ELECTION_OFFICER', 'query-console'],
      ['saeo', 'STATE_ADMIN_ELECTION_OFFICER', 'query-console'],
    ]) await t.test(`${role} needs valid password and synthetic descriptor`, async () => {
      const f = await fixture({ role });
      await f.page.locator(`#role-${key}`).click();
      assert.equal(await f.page.locator('#officer-id-input').inputValue(), '');
      assert.equal(await f.page.locator('#security-pwd-input').inputValue(), '');
      await f.consent();
      await f.credentials('wrong-password');
      await f.submitFailure(/Invalid credentials/);
      assert.equal(await f.page.evaluate(() => faceMock.captures), 0);
      await f.page.waitForFunction(() => faceMock.parallel);
      await f.credentials();
      await f.page.locator('#clean-signin-btn').click();
      await f.page.waitForURL(new RegExp(landing));
      assert.equal(f.calls.upload, 1);
      assert.equal(await f.page.evaluate(() => JSON.parse(sessionStorage.getItem('voteguard.session')).token), 'face-verified');
      await f.close();
    });

    for (const options of [{ mode: 'simulated' }, { configUnavailable: true }, { enrollmentRequired: false }]) {
      await t.test(`unsafe configuration ${JSON.stringify(options)} fails closed`, async () => {
        const f = await fixture(options);
        await f.consent(); await f.credentials();
        await f.submitFailure(/enable strict face mode and required enrollment/);
        assert.equal(await f.page.evaluate(() => faceMock.captures), 0);
        await f.close();
      });
    }
    await t.test('consent is required before capture and upload', async () => {
      const f = await fixture();
      await f.credentials();
      await f.submitFailure(/explicit consent/);
      await f.page.locator('#face-retry-btn').click();
      assert.match(await f.page.locator('#face-cam-status').textContent(), /explicit consent/);
      assert.equal(await f.page.evaluate(() => faceMock.captures + faceMock.starts), 0);
      await f.close();
    });
    await t.test('role mismatch denies before capture and upload; role switch clears credentials', async () => {
      const f = await fixture({ role: 'ADMIN' });
      await f.credentials(); await f.consent();
      await f.submitFailure(/different role/);
      assert.equal(await f.page.evaluate(() => faceMock.captures), 0);
      await f.page.evaluate(() => toggleCleanPassword());
      await f.page.locator('#role-admin').click();
      assert.equal(await f.page.locator('#officer-id-input').inputValue(), '');
      assert.equal(await f.page.locator('#security-pwd-input').inputValue(), '');
      assert.equal(await f.page.locator('#security-pwd-input').getAttribute('type'), 'password');
      await f.close();
    });
    await t.test('camera failure does not block password submission and Check Again recovers', async () => {
      const f = await fixture({ cameraFail: true });
      await f.consent(); await f.credentials();
      await f.submitFailure(/Allow camera access/);
      assert.equal(f.calls.login, 1);
      await f.page.evaluate(() => { faceMock.cameraFail = false; });
      await f.page.locator('#face-retry-btn').click();
      await f.page.waitForFunction(() => !document.getElementById('face-retry-btn').disabled);
      assert.match(await f.page.locator('#face-cam-status').textContent(), /No descriptor was uploaded/);
      await f.page.locator('#clean-signin-btn').click();
      await f.page.waitForURL(/officer-booth-dashboard/);
      assert.equal(f.calls.upload, 1);
      await f.close();
    });
    for (const failure of ['captureFail', 'captureThrow', 'modelFail']) {
      await t.test(`${failure} restores retry button and clears partial session`, async () => {
        const f = await fixture();
        await f.page.evaluate(failure => { faceMock[failure] = true; }, failure);
        await f.consent(); await f.credentials();
        await f.submitFailure(/No face found|Capture rejected|Models unavailable/);
        await f.page.locator('#face-retry-btn').click();
        await f.page.waitForFunction(() => !document.getElementById('face-retry-btn').disabled);
        assert.match(await f.page.locator('#face-cam-status').textContent(), /No face found|Capture rejected|Models unavailable/);
        await f.page.evaluate(failure => { faceMock[failure] = false; }, failure);
        await f.page.locator('#face-retry-btn').click();
        await f.page.waitForFunction(() => !document.getElementById('face-retry-btn').disabled);
        assert.match(await f.page.locator('#face-cam-status').textContent(), /No descriptor was uploaded/);
        assert.equal(f.calls.upload, 0);
        await f.close();
      });
    }
    await t.test('server face rejection clears password-only session', async () => {
      const f = await fixture({ faceDenied: true });
      await f.credentials(); await f.consent();
      await f.page.locator('#clean-signin-btn').click();
      await f.page.waitForFunction(() => !document.getElementById('clean-signin-btn').disabled);
      assert.match(await f.page.locator('#auth-banner').textContent(), /Enrolled-face verification failed/);
      assert.equal(await f.page.evaluate(() => sessionStorage.getItem('voteguard.session')), null);
      assert.equal(f.calls.upload, 1);
      await f.close();
    });
    await t.test('local preview preserves password session but stays visibly read-only', async () => {
      const f = await fixture({ localPasswordPreview: true, noEnrollment: true });
      await f.credentials(); await f.consent();
      await f.page.locator('#clean-signin-btn').click();
      await f.page.waitForFunction(() => !document.getElementById('clean-signin-btn').disabled);
      assert.equal(await f.page.locator('#local-preview-offer').isVisible(), true);
      assert.equal(await f.page.evaluate(() => JSON.parse(sessionStorage.getItem('voteguard.session')).token), 'password-only');
      await f.page.locator('#local-preview-btn').click();
      await f.page.waitForURL(/officer-booth-dashboard/);
      assert.equal(await f.page.evaluate(() => sessionStorage.getItem('voteguard.localPreview')), '1');
      await f.close();
    });
    await t.test('local preview needs neither camera consent nor a face descriptor', async () => {
      const f = await fixture({ localPasswordPreview: true });
      await f.credentials();
      await f.page.locator('#clean-signin-btn').click();
      await f.page.waitForFunction(() => !document.getElementById('clean-signin-btn').disabled);
      assert.equal(await f.page.locator('#local-preview-offer').isVisible(), true);
      assert.match(await f.page.locator('#auth-banner').textContent(), /Password accepted/);
      assert.equal(f.calls.upload, 0);
      assert.equal(await f.page.evaluate(() => faceMock.starts + faceMock.captures), 0);
      await f.page.locator('#local-preview-btn').click();
      await f.page.waitForURL(/officer-booth-dashboard/);
      await f.close();
    });
    await t.test('hosted-style config never offers the local preview', async () => {
      const f = await fixture({ noEnrollment: true, localPasswordPreview: false });
      await f.credentials(); await f.consent();
      await f.page.locator('#clean-signin-btn').click();
      await f.page.waitForFunction(() => !document.getElementById('clean-signin-btn').disabled);
      assert.equal(await f.page.locator('#local-preview-offer').isVisible(), false);
      assert.equal(await f.page.evaluate(() => sessionStorage.getItem('voteguard.session')), null);
      await f.close();
    });
  } finally {
    if (browser) await browser.close();
    child.kill();
  }
});
