const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');

test('six languages persist, restore English, handle live text/attributes, and fit mobile/sidebar', { timeout: 60000 }, async () => {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'), env: { ...process.env, FRONTEND_PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let browser;
  try {
    const port = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('exit', code => reject(new Error(`Server exited ${code}`)));
      let output = '';
      child.stdout.on('data', data => { output += data; const match = output.match(/localhost:(\d+)/); if (match) resolve(match[1]); });
    });
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
    const context = await browser.newContext({ viewport: { width: 320, height: 800 } });
    // HTML integration belongs to the main agent. Exercise the pending script tag
    // against the real auth page without changing its file or masking core code.
    await context.route('**/officer-auth.html', async route => {
      const response = await route.fetch();
      let html = await response.text();
      if (!html.includes('i18n/south-dictionary.js')) html = html.replace('<script src="i18n/i18n-core.js">', '<script src="i18n/south-dictionary.js"></script><script src="i18n/i18n-core.js">');
      await route.fulfill({ response, body: html });
    });
    await context.route('**/health', route => route.fulfill({ json: { service: 'vision-ballot', status: 'ok' } }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://localhost:${port}/officer-auth.html`);
    const codes = ['en', 'hi', 'te', 'ta', 'kn', 'ml'];
    assert.deepEqual(await page.locator('#vg-lang-toggle button').evaluateAll(buttons => buttons.map(button => button.dataset.vgLang)), codes);
    const counts = await page.evaluate(() => Object.fromEntries(Object.entries(VG_SOUTH_DICT).map(([lang, dictionary]) => [lang, Object.keys(dictionary).length])));
    const hindiCount = await page.evaluate(() => Object.keys(VG_DICT).length);
    assert.deepEqual(counts, { te: hindiCount, ta: hindiCount, kn: hindiCount, ml: hindiCount });
    const coverage = await page.evaluate(() => Object.fromEntries(Object.entries(VG_SOUTH_DICT).map(([lang, dictionary]) => [lang, Object.keys(VG_DICT).filter(key => !dictionary[key])])));
    assert.deepEqual(coverage, { te: [], ta: [], kn: [], ml: [] });
    for (const code of codes) {
      await page.locator(`[data-vg-lang="${code}"]`).click();
      assert.equal(await page.locator('html').getAttribute('lang'), code);
      assert.equal(await page.locator(`[data-vg-lang="${code}"]`).getAttribute('aria-pressed'), 'true');
      await page.reload();
      assert.equal(await page.locator('html').getAttribute('lang'), code);
      assert.equal(await page.evaluate(() => localStorage.getItem('voteguard_lang')), code);
      const heading = await page.evaluate(lang => lang === 'en' ? 'Welcome to your station.' : (lang === 'hi' ? VG_DICT : VG_SOUTH_DICT[lang])['Welcome to your station.'], code);
      assert.equal(await page.locator('h1').textContent(), heading);
      await page.evaluate(() => {
        const fixture = document.createElement('section'); fixture.id = 'language-fixture';
        fixture.innerHTML = '<p id="live">Vote Recorded</p><input id="live-input" placeholder="Voter ID" title="Voter ID" aria-label="Voter ID"><p id="fallback">Unmapped example 🗳️</p><span class="material-symbols-outlined" title="Voter ID">Vote Recorded</span><button data-vg-lang="fixture">Vote Recorded</button>';
        document.body.append(fixture);
      });
      const expected = await page.evaluate(lang => lang === 'en' ? 'Vote Recorded' : (lang === 'hi' ? VG_DICT : VG_SOUTH_DICT[lang])['Vote Recorded'], code);
      await page.waitForFunction(value => document.getElementById('live').textContent === value, expected);
      assert.equal(await page.locator('#fallback').textContent(), 'Unmapped example 🗳️');
      assert.equal(await page.locator('#language-fixture .material-symbols-outlined').textContent(), 'Vote Recorded');
      assert.equal(await page.locator('#language-fixture .material-symbols-outlined').getAttribute('title'), 'Voter ID');
      assert.equal(await page.locator('[data-vg-lang="fixture"]').textContent(), 'Vote Recorded');
      await page.evaluate(() => {
        document.getElementById('live').firstChild.nodeValue = 'Election Closed';
        for (const attr of ['placeholder', 'title', 'aria-label']) document.getElementById('live-input').setAttribute(attr, 'Sign Out');
      });
      await page.waitForFunction(lang => {
        const dictionary = lang === 'hi' ? VG_DICT : VG_SOUTH_DICT[lang] || {};
        return document.getElementById('live').textContent === (dictionary['Election Closed'] || 'Election Closed') &&
          ['placeholder', 'title', 'aria-label'].every(attr => document.getElementById('live-input').getAttribute(attr) === (dictionary['Sign Out'] || 'Sign Out'));
      }, code);
      // Missing strings must replace a previous translation, including on attrs.
      await page.evaluate(() => {
        document.getElementById('live').firstChild.nodeValue = 'Unmapped new status';
        document.getElementById('live-input').setAttribute('title', 'Unmapped title');
        VG_I18N.setLang('en'); // same-task switch before observer delivery
      });
      assert.equal(await page.locator('#live').textContent(), 'Unmapped new status');
      for (const attr of ['placeholder', 'aria-label']) assert.equal(await page.locator('#live-input').getAttribute(attr), 'Sign Out');
      assert.equal(await page.locator('#live-input').getAttribute('title'), 'Unmapped title');
      await page.locator('#language-fixture').evaluate(el => el.remove());
      await page.locator('[data-vg-lang="en"]').focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('h1').textContent(), 'Welcome to your station.');
    }
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      for (const code of codes) {
        await page.locator(`[data-vg-lang="${code}"]`).click();
        const metrics = await page.evaluate(() => {
          return { overflow: document.documentElement.scrollWidth > innerWidth + 1,
            badButtons: [...document.querySelectorAll('#vg-lang-toggle button')].filter(button => {
              const rect = button.getBoundingClientRect();
              return rect.width < 44 || rect.height < 44 || parseFloat(getComputedStyle(button).fontSize) < 16;
            }).length };
        });
        if (metrics.overflow) console.log(await page.evaluate(() => [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 12).map(el => ({ tag: el.tagName, id: el.id, cls: el.className, right: el.getBoundingClientRect().right, width: el.getBoundingClientRect().width }))));
        assert.deepEqual(metrics, { overflow: false, badButtons: 0 }, `${width}/${code}`);
      }
    }
    await page.evaluate(() => { document.getElementById('vg-lang-toggle').parentElement.style.width = '180px'; });
    assert.equal(await page.locator('#vg-lang-toggle').evaluate(el => {
      return el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX === 'auto' && [...el.querySelectorAll('button')].every(button => {
        const rect = button.getBoundingClientRect();
        return rect.width >= 44 && rect.height >= 44;
      });
    }), true);
    await page.goto(`http://localhost:${port}/home.html`);
    await page.setViewportSize({ width: 320, height: 800 });
    assert.equal(await page.locator('#vg-lang-toggle').isVisible(), true, 'home language controls must remain visible on phones');
    assert.equal(await page.locator('#vg-lang-toggle button').count(), 6);
    assert.equal(await page.locator('#vg-lang-toggle button').first().evaluate(el => parseFloat(getComputedStyle(el).fontSize)), 16);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    if (browser) await browser.close();
    child.kill();
  }
});
