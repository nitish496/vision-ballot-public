const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function api(fetch) {
  const data = new Map([['voteguard.session', JSON.stringify({ token: 'test-token', user: { role: 'BOOTH_OFFICER' } })]]);
  const window = {}, timers = new Map();
  const location = { hostname: 'localhost', port: '3000', protocol: 'http:', pathname: '/officer-auth', href: 'unchanged' };
  let id = 0;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../stitch-pages/voteguard-api.js'), 'utf8'), {
    window, location, fetch, AbortController, Date,
    sessionStorage: { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) },
    setTimeout: (fn, delay) => { timers.set(++id, { fn, delay }); return id; }, clearTimeout: id => timers.delete(id),
  });
  return { client: window.VoteGuard, timers, location };
}
const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

test('concurrent readiness checks share one health GET and cache success', async () => {
  let resolve, calls = 0;
  const { client } = api(() => { calls++; return new Promise(r => { resolve = r; }); });
  const first = client.ensureBackendReady(), second = client.ensureBackendReady();
  assert.equal(calls, 1);
  resolve(response({ service: 'vision-ballot', status: 'ok' }));
  assert.equal((await first).ok, true); assert.equal((await second).ok, true);
  await client.ensureBackendReady(); assert.equal(calls, 1);
});

test('login does not submit credentials to an unverified or unavailable backend', async () => {
  const calls = [];
  const { client } = api(async url => { calls.push(url); return response({ service: 'wrong-server', status: 'ok' }); });
  assert.equal((await client.login('user', 'password')).ok, false);
  assert.equal(calls.length, 1); assert.match(calls[0], /\/health$/);
});

test('cold-start timeout ends cleanly and can be checked again without replaying a POST', async () => {
  let calls = 0;
  const { client, timers } = api((_url, options) => {
    calls++;
    if (calls > 1) return Promise.resolve(response({ service: 'vision-ballot', status: 'ok' }));
    return new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => {
      const error = new Error('timeout'); error.name = 'AbortError'; reject(error);
    }));
  });
  const login = client.login('user', 'password');
  [...timers.values()].find(t => t.delay === 75000).fn();
  const result = await login;
  assert.equal(result.ok, false); assert.match(result.data.message, /no sign-in was submitted/);
  assert.equal(calls, 1);
  assert.equal((await client.ensureBackendReady()).ok, true);
});

test('timed-out arming is reported once, never automatically resubmitted', async () => {
  let calls = 0;
  const { client } = api(async () => { calls++; const e = new Error('timeout'); e.name = 'AbortError'; throw e; });
  const result = await client.armEvmVote('VG-0001');
  assert.equal(result.ok, false); assert.equal(result.data.code, 'REQUEST_TIMEOUT'); assert.equal(calls, 1);
});

test('an expired session on the clean login URL does not redirect to itself', async () => {
  const { client, location } = api(async () => response({ success: false, message: 'Session expired' }, 401));
  await client.faceVerify();
  assert.equal(location.href, 'unchanged');
});
