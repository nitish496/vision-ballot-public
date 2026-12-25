const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');

test('language has a dedicated region, translates sign-in, persists, and supports keyboard focus', { timeout: 60000 }, async () => {
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, FRONTEND_PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let browser;
  try {
    const port = await new Promise((resolve, reject) => {
      child.on('error', reject); child.on('exit', code => reject(new Error(`Server exited ${code}`)));
      child.stdout.on('data', s => { const m = String(s).match(/localhost:(\d+)/); if (m) resolve(m[1]); });
    });
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
    for (const width of [375, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      await context.route('**/health', route => route.fulfill({ json: { service: 'vision-ballot', status: 'ok' } }));
      const page = await context.newPage();
      await page.goto(`http://localhost:${port}/officer-auth.html`);
      assert.equal(await page.locator('.vb-language-region #vg-lang-toggle').count(), 1);
      await page.locator('[data-vg-lang="hi"]').click();
      assert.equal(await page.locator('html').getAttribute('lang'), 'hi');
      assert.equal(await page.locator('h1').textContent(), 'अपने मतदान केंद्र में आपका स्वागत है।');
      assert.equal(await page.locator('[data-vg-lang="hi"]').getAttribute('aria-pressed'), 'true');
      await page.reload();
      assert.equal(await page.locator('html').getAttribute('lang'), 'hi');
      await page.locator('[data-vg-lang="en"]').focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('html').getAttribute('lang'), 'en');
      const boxes = await page.evaluate(() => {
        const a = document.getElementById('vg-lang-toggle').getBoundingClientRect();
        const b = document.getElementById('clean-signin-btn').getBoundingClientRect();
        return { overlap: a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom,
          overflow: document.documentElement.scrollWidth > innerWidth + 1, introCount: document.querySelectorAll('.vb-auth-intro').length };
      });
      assert.equal(boxes.overlap, false); assert.equal(boxes.overflow, false); assert.equal(boxes.introCount, 1);
      await context.close();
    }
    const context = await browser.newContext({ viewport: { width: 375, height: 900 } });
    const page = await context.newPage();
    await page.goto(`http://localhost:${port}/officer-auth.html`);
    const sidebarLanguage = await page.evaluate(() => {
      document.body.className = 'vb-page vb-workspace';
      const sidebar = document.createElement('aside');
      sidebar.className = 'vb-sidebar';
      sidebar.style.width = '216px';
      const region = document.querySelector('.vb-language-region');
      sidebar.append(region);
      document.body.prepend(sidebar);
      const group = document.getElementById('vg-lang-toggle');
      const buttons = [...group.querySelectorAll('button')];
      const label = region.querySelector('.vb-language-label').getBoundingClientRect();
      const groupBox = group.getBoundingClientRect();
      const buttonTops = buttons.map(button => Math.round(button.getBoundingClientRect().top));
      return { singleRow: getComputedStyle(group).flexWrap === 'nowrap' && new Set(buttonTops).size === 1,
        labelInline: label.left < groupBox.left && Math.abs((label.top + label.bottom) / 2 - (groupBox.top + groupBox.bottom) / 2) < 8,
        wrapsLetters: buttons.some(button => getComputedStyle(button).overflowWrap !== 'normal' || button.scrollHeight > 50),
        panel: getComputedStyle(region).backgroundColor !== 'rgba(0, 0, 0, 0)' || getComputedStyle(region).borderTopWidth !== '0px',
        overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    assert.deepEqual(sidebarLanguage, { singleRow: true, labelInline: true, wrapsLetters: false, panel: false, overflow: false });
    await context.close();
  } finally { if (browser) await browser.close(); child.kill(); }
});
