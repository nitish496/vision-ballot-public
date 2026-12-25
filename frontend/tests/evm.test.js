const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('local config uses the local backend while hosted config uses the same-origin proxy', () => {
  for (const [hostname, expected] of [
    ['localhost', 'http://localhost:5050/api'],
    ['127.0.0.1', 'http://127.0.0.1:5050/api'],
    ['your-voteguard-frontend.example', '/api'],
  ]) {
    const window = {};
    vm.runInNewContext(read('stitch-pages/config.js'), { window, location: { hostname, protocol: 'http:' } });
    assert.equal(window.VOTEGUARD_API_BASE, expected);
  }
  const window = { VOTEGUARD_API_BASE: 'http://192.168.1.4:5099/api' };
  vm.runInNewContext(read('stitch-pages/config.js'), { window, location: { hostname: 'localhost', protocol: 'http:' } });
  assert.equal(window.VOTEGUARD_API_BASE, 'http://192.168.1.4:5099/api');
});

test('static server supplies the actual port, survives malformed URLs, and blocks sibling traversal', async () => {
  const child = spawn(process.execPath, [path.join(root, 'server.js')], {
    env: { ...process.env, FRONTEND_PORT: '0', BACKEND_PORT: '5099' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const port = await new Promise((resolve, reject) => {
      let output = '';
      child.on('error', reject);
      child.on('exit', (code) => reject(new Error(`server exited: ${code}`)));
      child.stdout.on('data', (data) => {
        output += data;
        const match = output.match(/localhost:(\d+)\/home/);
        if (match) resolve(match[1]);
      });
    });
    const base = `http://127.0.0.1:${port}`;
    const config = await fetch(`${base}/config.js`);
    const window = {};
    vm.runInNewContext(await config.text(), { window, location: { protocol: 'http:', hostname: '192.168.1.4' } });
    assert.equal(window.VOTEGUARD_API_BASE, 'http://192.168.1.4:5099/api');
    assert.equal(config.headers.get('cache-control'), 'no-store');
    assert.equal((await fetch(`${base}/%ZZ`)).status, 400);
    assert.equal((await fetch(`${base}/%00`)).status, 400);
    assert.equal((await fetch(`${base}/..%2fstitch-pages-other%2fsecret.txt`)).status, 400);
    assert.equal((await fetch(`${base}/home.html`)).status, 200);
  } finally { child.kill(); }
});

function ballot(overrides = {}) {
  const html = read('stitch-pages/vote-ballot.html');
  const nodes = new Map();
  for (const [, id] of html.matchAll(/id="([^"]+)"/g)) {
    const classes = new Set(['hidden']);
    const handlers = {};
    nodes.set(id, {
      textContent: '', disabled: false, innerHTML: '', handlers,
      classList: {
        add: (...items) => items.forEach((i) => classes.add(i)),
        remove: (...items) => items.forEach((i) => classes.delete(i)),
        toggle: (i, on) => on ? classes.add(i) : classes.delete(i),
        contains: (i) => classes.has(i),
      },
      addEventListener: (name, handler) => { handlers[name] = handler; },
    });
  }
  const timers = new Map();
  let timerId = 0;
  const schedule = (fn, delay) => { const id = ++timerId; timers.set(id, { fn, delay }); return id; };
  const user = { role: 'BOOTH_OFFICER', name: 'Officer', boothId: 'booth-1' };
  const ok = (data) => ({ ok: true, data });
  const VoteGuard = {
    currentUser: () => user, apiBase: 'http://localhost:5050/api',
    getBoothDashboard: async () => ok({ booth: { boothCode: 'VB-101', name: 'Demo' }, election: { status: 'IN_PROGRESS' } }),
    verifyVoter: async () => ok({ eligible: true, voter: { voterId: 'voter-1', name: 'Voter', age: 25 } }),
    listCandidates: async () => ok([{ id: 'candidate-1', name: 'Candidate' }]),
    armEvmVote: async () => ok({ buttons: [], expiresAt: Date.now() + 120000 }),
    getEvmStatus: async () => ok({ armed: true, voterId: 'voter-1', expiresAt: Date.now() + 120000, device: { connected: true } }),
    cancelEvmVote: async () => ok({ armed: false }),
    escapeHtml: (s) => String(s), showBanner: (node, text) => { node.textContent = text; },
    ...overrides,
  };
  const location = { search: '?voterId=voter-1', href: '' };
  const pollStatus = VoteGuard.getEvmStatus;
  let initialStatusRead = false;
  VoteGuard.getEvmStatus = () => {
    if (!initialStatusRead) {
      initialStatusRead = true;
      return Promise.resolve(overrides.initialStatus || ok({ armed: false, device: { connected: false } }));
    }
    return pollStatus();
  };
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)];
  vm.runInNewContext(scripts.find((s) => s[1].includes('let currentElection'))[1], {
    window: { location }, location, VoteGuard, URLSearchParams, Date,
    VG_I18N: { t: (value) => value, template: (value, params = {}) => String(value).replace(/\{([^}]+)\}/g, (_, key) => params[key] ?? `{${key}}`) },
    document: { getElementById: (id) => { assert.ok(nodes.has(id), `missing DOM node ${id}`); return nodes.get(id); } },
    setTimeout: schedule, setInterval: schedule,
    clearTimeout: (id) => timers.delete(id), clearInterval: (id) => timers.delete(id),
  });
  return { nodes, timers, click: (id) => nodes.get(id).handlers.click() };
}

test('arming uses a real disabled button and sequential polling', async () => {
  let statusCalls = 0;
  let resolveStatus;
  const ui = ballot({ getEvmStatus: () => { statusCalls++; return new Promise((resolve) => { resolveStatus = resolve; }); } });
  await flush();
  await ui.click('btn-enable-vote');
  assert.equal(ui.nodes.get('btn-enable-vote').disabled, true);
  await ui.click('btn-enable-vote');
  assert.equal(statusCalls, 1);
  assert.equal([...ui.timers.values()].filter((t) => t.delay === 3000).length, 0);
  resolveStatus({ ok: true, data: { armed: true, voterId: 'voter-1', expiresAt: Date.now() + 120000, device: { connected: true } } });
  await flush();
  assert.match(ui.nodes.get('evm-link-label').textContent, /ESP32 connected/);
  assert.equal([...ui.timers.values()].filter((t) => t.delay === 3000).length, 1);
});

test('a failed cancellation keeps the EVM waiting and reports the failure', async () => {
  const ui = ballot({ cancelEvmVote: async () => ({ ok: false, data: { message: 'Network offline' } }) });
  await flush();
  await ui.click('btn-enable-vote');
  await flush();
  await ui.click('btn-cancel-evm');
  assert.equal(ui.nodes.get('evm-waiting').classList.contains('hidden'), false);
  assert.match(ui.nodes.get('page-banner').textContent, /Cancellation failed.*may still be armed/);
});

test('another voter\'s retained result cannot show success for this voter', async () => {
  const ui = ballot({ getEvmStatus: async () => ({ ok: true, data: { armed: false, result: { voterId: 'different-voter', candidateId: 'candidate-1' } } }) });
  await flush();
  await ui.click('btn-enable-vote');
  await flush();
  assert.equal(ui.nodes.get('state-success').classList.contains('hidden'), true);
  assert.match(ui.nodes.get('evm-error-message').textContent, /No signal/);
});

test('an in-flight poll cannot revive a successfully cancelled session', async () => {
  let resolveStatus;
  const ui = ballot({ getEvmStatus: () => new Promise((resolve) => { resolveStatus = resolve; }) });
  await flush();
  await ui.click('btn-enable-vote');
  await ui.click('btn-cancel-evm');
  resolveStatus({ ok: true, data: { armed: true, voterId: 'voter-1' } });
  await flush();
  assert.equal(ui.nodes.get('evm-link-label').textContent, 'EVM idle');
  assert.equal(ui.nodes.get('btn-enable-vote').disabled, false);
  assert.equal([...ui.timers.values()].filter((t) => t.delay === 3000).length, 1);
});

test('reloading an armed ballot resumes polling without replacing its voter', async () => {
  let armCalls = 0;
  const ui = ballot({
    initialStatus: { ok: true, data: { armed: true, voterId: 'voter-1', expiresAt: Date.now() + 120000 } },
    armEvmVote: async () => { armCalls++; throw new Error('must not re-arm'); },
  });
  await flush();
  assert.equal(ui.nodes.get('btn-enable-vote').disabled, true);
  assert.match(ui.nodes.get('evm-link-label').textContent, /ESP32 connected/);
  await ui.click('btn-enable-vote');
  assert.equal(armCalls, 0);
});

test('idle ballots discover a heartbeat without requiring Enable Vote', async () => {
  const ui = ballot({ getEvmStatus: async () => ({ ok: true, data: { armed: false, device: { connected: true } } }) });
  await flush();
  assert.match(ui.nodes.get('evm-link-label').textContent, /not confirmed/);
  await [...ui.timers.values()].find((t) => t.delay === 3000).fn();
  assert.match(ui.nodes.get('evm-link-label').textContent, /connected.*idle/);
  assert.equal(ui.nodes.get('btn-enable-vote').disabled, false);
});

test('lost arm response reconciles the armed session and exposes Cancel', async () => {
  let calls = 0;
  const ui = ballot({ armEvmVote: async () => { calls++; return { ok: false, status: 0, data: { message: 'Network lost' } }; } });
  await flush();
  await ui.click('btn-enable-vote');
  await flush();
  assert.equal(ui.nodes.get('btn-cancel-evm').classList.contains('hidden'), false);
  assert.equal(ui.nodes.get('btn-enable-vote').disabled, true);
  assert.match(ui.nodes.get('evm-link-label').textContent, /connected.*armed/);
  await ui.click('btn-enable-vote');
  assert.equal(calls, 1);
});
