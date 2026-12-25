const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

test('all pages fit phone, tablet, landscape, and laptop viewports; navigation and dialogs work', { timeout: 180000 }, async () => {
  const repo = path.resolve(__dirname, '../..');
  const backend = path.join(repo, 'backend');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vision-ballot-responsive-'));
  const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: `file:${path.join(temp, 'test.db')}`,
    JWT_SECRET: 'responsive-browser-test-secret-at-least-32-characters', FACE_MODE: 'simulated' };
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
      const socket = net.createServer(); socket.on('error', reject);
      socket.listen(0, '127.0.0.1', () => { const port = socket.address().port; socket.close(() => resolve(port)); });
    }));
    for (const script of ['migrate', 'seed']) execFileSync(process.execPath, [`dist/src/db/${script}.js`], { cwd: backend, env, stdio: 'pipe' });
    const backendPort = await start('dist/src/server.js', backend, env, /local:  http:\/\/localhost:(\d+)/);
    const frontPort = await start('server.js', path.join(repo, 'frontend'), { ...env, FRONTEND_PORT: '0', BACKEND_PORT: String(backendPort) }, /localhost:(\d+)\/home/);
    const api = `http://127.0.0.1:${backendPort}/api`;
    const post = async (route, body, token) => {
      const response = await fetch(api + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
      const result = await response.json();
      assert.equal(response.status, 200, `${route}: ${result.message}`);
      return result.data;
    };
    const admin = await post('/auth/login', { username: 'admin01', password: 'Admin@123' });
    await post('/election/start', { name: 'Responsive test election' }, admin.token);
    const officer = await post('/auth/login', { username: 'officer01', password: 'Officer@123' });
    officer.token = (await post('/auth/face-verify', {}, officer.token)).token;
    const state = await post('/auth/login', { username: 'saeo01', password: 'State@123' });
    state.token = (await post('/auth/face-verify', {}, state.token)).token;
    browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
    const pages = fs.readdirSync(path.join(repo, 'frontend/stitch-pages')).filter((file) => file.endsWith('.html'));
    const failures = [];
    const sizes = [[320, 740], [375, 812], [430, 932], [768, 1024], [844, 390], [1024, 768], [1366, 768], [1440, 900]];
    for (const [width, height] of sizes) {
      for (const file of pages) {
        const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        const session = file === 'live-results.html' ? state : ['admin-control-center.html', 'query-console.html', 'face-enrollment.html'].includes(file) ? admin : officer;
        if (file !== 'officer-auth.html') await page.addInitScript((value) => sessionStorage.setItem('voteguard.session', JSON.stringify(value)), session);
        const suffix = file === 'vote-ballot.html' ? '?voterId=VG-0001' : '';
        await page.goto(`http://127.0.0.1:${frontPort}/${file}${suffix}`, { waitUntil: 'domcontentloaded' });
        // External font requests must not hold the app's navigation test open.
        await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 2000))]));
        if (file === 'officer-booth-dashboard.html') await page.waitForFunction(() => !document.getElementById('booth-name').textContent.includes('Loading'));
        if (file === 'vote-ballot.html') await page.waitForFunction(() => !document.getElementById('state-ballot').classList.contains('hidden'));
        const metrics = await page.evaluate(() => ({
          width: innerWidth, scroll: document.documentElement.scrollWidth,
          offenders: [...document.querySelectorAll('body *')].filter((el) => {
            const r = el.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('.vb-table-scroll');
          }).slice(0, 6).map((el) => `${el.tagName}.${el.className}: ${Math.round(el.getBoundingClientRect().right)}`),
          smallButtons: [...document.querySelectorAll('button')].filter((el) => {
            const r = el.getBoundingClientRect(); return r.width && r.height && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[inert]') && (r.width < 43.5 || r.height < 43.5);
          }).map((el) => el.id || el.textContent.trim().slice(0, 30)),
          runtimeTailwind: !!document.querySelector('script[src*="cdn.tailwindcss.com"]'),
          headingWidth: document.querySelector('h1')?.getBoundingClientRect().width,
          languageOverlap: (() => {
            const lang = document.getElementById('vg-lang-toggle')?.getBoundingClientRect();
            const logout = document.getElementById('btn-logout')?.getBoundingClientRect();
            return !!(lang && logout && lang.width && logout.width && lang.right > logout.left && lang.left < logout.right && lang.bottom > logout.top && lang.top < logout.bottom);
          })(),
        }));
        if (metrics.scroll > width + 1) failures.push(`${file} ${width}x${height}: ${JSON.stringify(metrics)}`);
        if (metrics.smallButtons.length) failures.push(`${file} ${width}: small buttons ${metrics.smallButtons.join(', ')}`);
        if (errors.length) failures.push(`${file} ${width}: JS ${errors.join(', ')}`);
        assert.equal(metrics.runtimeTailwind, false);
        if (metrics.headingWidth && metrics.headingWidth < 120) failures.push(`${file} ${width}: unreadably narrow heading`);
        if (metrics.languageOverlap) failures.push(`${file} ${width}: language toggle overlaps sign-out`);
        if (width === 375 && await page.locator('.vb-menu-toggle').count()) {
          await page.locator('.vb-menu-toggle').click();
          assert.equal(await page.locator('.vb-menu-toggle').getAttribute('aria-expanded'), 'true');
          await page.keyboard.press('Escape');
          assert.equal(await page.locator('.vb-menu-toggle').getAttribute('aria-expanded'), 'false');
          assert.equal(await page.locator('body').evaluate((el) => el.classList.contains('vb-nav-open')), false);
        }
        if (file === 'officer-booth-dashboard.html' && [375, 1366].includes(width)) {
          await page.screenshot({ path: path.join(temp, `officer-${width}.png`), fullPage: true });
        }
        if (file === 'officer-booth-dashboard.html' && width === 375) {
          await page.setViewportSize({ width: 375, height: 400 });
          await page.locator('#btn-raise-query').click();
          await page.waitForSelector('[role="dialog"]');
          const dialog = await page.locator('[role="dialog"]').boundingBox();
          assert.ok(dialog.y >= 0 && dialog.y + dialog.height <= 401, `Dialog exceeds screen: ${JSON.stringify(dialog)}`);
          await page.keyboard.press('Escape');
          assert.equal(await page.locator('[role="dialog"]').count(), 0);
          assert.equal(await page.locator('#btn-raise-query').evaluate((el) => document.activeElement === el), true);
        }
        await page.close();
      }
    }
    console.log(`Checked ${sizes.length * pages.length} page/viewport combinations. Screenshots: ${temp}`);
    assert.deepEqual(failures, []);
  } finally {
    if (browser) await browser.close();
    for (const child of children) child.kill();
  }
});
