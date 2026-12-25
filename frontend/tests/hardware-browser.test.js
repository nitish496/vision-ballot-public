// Run with NODE_PATH pointing at a Playwright installation if it is not
// installed locally. Uses an isolated DB; never resets the user's dev.db.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const net = require('node:net');
const { chromium } = require('playwright');
const { Esp32Simulator } = require('./esp32-simulator');

test('desktop and phone ballots arm, record device votes, confirm success, and refuse duplicates', { timeout: 60000 }, async () => {
  const repo = path.resolve(__dirname, '../..');
  const backend = path.join(repo, 'backend');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vision-ballot-e2e-'));
  const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: `file:${path.join(temp, 'test.db')}`,
    JWT_SECRET: 'hardware-browser-test-secret-at-least-32-characters', EVM_DEVICE_KEY: 'hardware-browser-test-key',
    FACE_MODE: 'simulated' };
  const children = [];
  let browser;
  const start = (file, cwd, childEnv, pattern) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [file], { cwd, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
    children.push(child);
    child.on('error', reject);
    child.on('exit', (code) => reject(new Error(`Server exited: ${code}`)));
    let output = '';
    child.stdout.on('data', (data) => { output += data; const m = output.match(pattern); if (m) resolve(Number(m[1])); });
    child.stderr.on('data', (data) => { output += data; });
  });
  try {
    env.PORT = String(await new Promise((resolve, reject) => {
      const socket = net.createServer();
      socket.on('error', reject);
      socket.listen(0, '127.0.0.1', () => { const port = socket.address().port; socket.close(() => resolve(port)); });
    }));
    for (const script of ['migrate', 'seed']) execFileSync(process.execPath, [`dist/src/db/${script}.js`], { cwd: backend, env, stdio: 'pipe' });
    const backendPort = await start('dist/src/server.js', backend, env, /local:  http:\/\/localhost:(\d+)/);
    const frontPort = await start('server.js', path.join(repo, 'frontend'), { ...env, FRONTEND_PORT: '0', BACKEND_PORT: String(backendPort) }, /localhost:(\d+)\/home/);
    const api = `http://127.0.0.1:${backendPort}/api`;
    const post = async (route, body, token, device = false) => {
      const res = await fetch(api + route, { method: 'POST', headers: { 'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(device ? { 'X-EVM-Device-Key': env.EVM_DEVICE_KEY } : {}) }, body: JSON.stringify(body) });
      return { status: res.status, json: await res.json() };
    };
    const admin = await post('/auth/login', { username: 'admin01', password: 'Admin@123' });
    assert.equal(admin.status, 200);
    assert.equal((await post('/election/start', { name: 'Hardware browser test' }, admin.json.data.token)).status, 200);
    const officer = await post('/auth/login', { username: 'officer01', password: 'Officer@123' });
    assert.equal(officer.status, 200);
    const face = await post('/auth/face-verify', {}, officer.json.data.token);
    assert.equal(face.status, 200);
    const session = { token: face.json.data.token, user: officer.json.data.user };
    const device = new Esp32Simulator(`http://127.0.0.1:${backendPort}`, session.user.boothId, env.EVM_DEVICE_KEY);
    assert.equal(await new Esp32Simulator(device.base, device.boothId, 'wrong-device-key').connect(), false);
    assert.equal(await new Esp32Simulator(device.base, '00000000-0000-4000-8000-000000000000', device.deviceKey).connect(), false);
    browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript((value) => sessionStorage.setItem('voteguard.session', JSON.stringify(value)), session);
    await page.goto(`http://127.0.0.1:${frontPort}/vote-ballot.html?voterId=VG-0001`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.getElementById('state-ballot').classList.contains('hidden'));
    assert.match(await page.locator('#evm-auth-caption').textContent(), new RegExp(`:${backendPort}/api`));
    await page.waitForFunction(() => document.getElementById('evm-link-label').textContent.includes('not confirmed'));
    assert.equal(await device.connect(), true);
    await page.waitForFunction(() => document.getElementById('evm-link-label').textContent.includes('connected · EVM idle'));
    // Server accepts arming, but the browser never receives the response.
    await page.route('**/api/evm/arm', async (route) => {
      await route.fetch();
      await route.abort('failed');
    }, { times: 1 });
    await page.locator('#btn-enable-vote').click();
    await page.waitForFunction(() => document.getElementById('evm-link-label').textContent.includes('connected · EVM armed'));
    assert.equal(await page.locator('#btn-cancel-evm').isVisible(), true);
    assert.equal(await page.locator('#btn-enable-vote').isDisabled(), true);
    const vote = await device.press(1);
    assert.equal(vote.status, 201);
    await page.waitForFunction(() => !document.getElementById('state-success').classList.contains('hidden'));
    assert.match(await page.locator('#success-timestamp').textContent(), /Vote #/);
    assert.equal(await page.locator('#success-candidate-name').count(), 0);
    assert.equal((await device.press(1)).status, 409);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`http://127.0.0.1:${frontPort}/vote-ballot.html?voterId=VG-0002`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.getElementById('state-ballot').classList.contains('hidden'));
    await page.locator('#btn-enable-vote').click();
    await page.waitForFunction(() => document.getElementById('evm-link-label').textContent.includes('ESP32 connected'));
    assert.equal((await device.press(2)).status, 201);
    await page.waitForFunction(() => !document.getElementById('state-success').classList.contains('hidden'));
    assert.ok(await page.locator('#success-timestamp').isVisible());
    assert.deepEqual(errors, []);
  } finally {
    if (browser) await browser.close();
    for (const child of children) child.kill();
    // Preserve the tiny generated test DB for diagnostics; no user DB touched.
  }
});
