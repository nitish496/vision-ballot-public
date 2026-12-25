const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const net = require('net');
const { spawn, spawnSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const backend = path.join(root, 'backend');
const windows = process.platform === 'win32';
process.chdir(root);
function run(args, cwd = backend) {
  console.log('\nRunning: npm ' + args.join(' '));
  const result = spawnSync(windows ? 'npm.cmd' : 'npm', args, { cwd, stdio: 'inherit', shell: windows });
  if (result.error || result.status !== 0) throw new Error('npm ' + args.join(' ') + ' failed. ' + (result.error?.message || 'See command output above.'));
}
function startNode(args, cwd) {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit' });
  child.on('error', err => console.error('Server failed:', err.message));
  child.on('exit', code => { if (code) console.error('Server exited with code ' + code + '. Read its error above.'); });
  return child;
}
function readPort(envText) {
  const value = envText.match(/^\s*PORT\s*=\s*["']?(\d+)/m)?.[1];
  const port = Number(value || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('backend/.env has an invalid PORT. Use a number from 1 to 65535.');
  return port;
}
function verifySqlite() {
  const check = spawnSync(process.execPath, ['-e', "const DB=require('better-sqlite3'); const db=new DB(':memory:'); if(db.prepare('select 1 as ok').get().ok!==1) process.exit(1); db.close();"], { cwd: backend, stdio: 'inherit' });
  if (check.error || check.status !== 0) throw new Error('SQLite could not start. Check Node.js 22 or newer; if needed, rename backend/node_modules and start again to reinstall dependencies.');
}
function checkPortFree(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', () => reject(new Error(`Port ${port} is already in use or unavailable. Close the other server and start again.`)));
    server.listen(port, '0.0.0.0', () => server.close(resolve));
  });
}
function checkBackend(port) {
  return new Promise((resolve) => {
    const request = http.get({ hostname: '127.0.0.1', port, path: '/health', timeout: 1500 }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        try {
          const data = JSON.parse(body);
          resolve(response.statusCode === 200 && data.status === 'ok' && data.service === 'vision-ballot');
        } catch { resolve(false); }
      });
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(false));
  });
}
async function waitForBackend(port, isExited) {
  for (let attempt = 0; attempt < 45; attempt++) {
    if (await checkBackend(port)) return;
    if (isExited()) throw new Error('The election backend stopped during startup. Read the backend error shown above.');
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error(`The election backend did not answer its health check on port ${port}. Check backend/.env and Windows Firewall.`);
}
async function main() {
try {
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('Node.js 22 or newer required. Install Node.js 22 LTS.');
  const envPath = path.join(backend, '.env');
  let env = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : fs.readFileSync(path.join(backend, '.env.example'), 'utf8');
  // Repair empty/placeholder secrets left by previous Windows launchers.
  const secret = env.match(/^JWT_SECRET\s*=\s*(.*)$/m)?.[1].trim().replace(/^['"]|['"]$/g, '');
  if (!secret || secret.length < 32 || secret.includes('replace-with-')) {
    env = env.replace(/^JWT_SECRET\s*=.*\r?\n?/gm, '');
    env += '\nJWT_SECRET="' + crypto.randomBytes(32).toString('hex') + '"\n';
  }
  // Older friend bundles shipped FACE_MODE=dummy, which the current backend
  // rejects during startup. Upgrade only that obsolete value automatically.
  env = env.replace(/^\s*FACE_MODE\s*=\s*["']?dummy["']?\s*$/m, 'FACE_MODE=simulated');
  fs.writeFileSync(envPath, env);
  const backendPort = readPort(env);
  const frontendPort = Number(process.env.FRONTEND_PORT || 3000);
  if (!Number.isInteger(frontendPort) || frontendPort < 1 || frontendPort > 65535 || frontendPort === backendPort) throw new Error('Frontend and backend ports must be valid and different.');
  await checkPortFree(backendPort);
  await checkPortFree(frontendPort);
  if (!fs.existsSync(path.join(backend, 'node_modules', '.bin', windows ? 'tsc.cmd' : 'tsc'))) {
    run(['ci', '--ignore-scripts', '--include=dev']);
  }
  verifySqlite();
  run(['run', 'db:migrate']);
  run(['run', 'build']);
  // Existing production wrapper seeds only if no users exist; safe after failed migrations.
  const seeded = spawnSync(process.execPath, ['dist/src/db/seed-if-empty.js'], { cwd: backend, stdio: 'inherit' });
  if (seeded.error || seeded.status !== 0) throw new Error('Database seeding failed. See output above.');
  console.log('\nStarting website and backend. Keep THIS window open.\nOpen http://localhost:3000/home.html\nOfficer: officer01 / Officer@123\nAdmin: admin01 / Admin@123\n');
  const api = startNode(['dist/src/server.js'], backend);
  let site;
  let apiExited = false;
  api.once('exit', () => { apiExited = true; });
  waitForBackend(backendPort, () => apiExited).then(() => {
    console.log(`\nBackend ready at http://localhost:${backendPort}/health`);
    console.log('For Arduino, use this computer’s LAN IP, port ' + backendPort + ', and the same backend as the browser.');
    site = startNode(['server.js'], path.join(root, 'frontend'));
    if (windows) setTimeout(() => {
      if (site.exitCode === null) spawn('cmd.exe', ['/c', 'start', '', `http://localhost:${frontendPort}/home.html`], { stdio: 'ignore' }).on('error', () => {});
    }, 1500);
  }).catch(err => {
    fs.writeFileSync(path.join(root, 'startup-error.txt'), String(err.stack));
    console.error('\nSTARTUP ERROR: ' + err.message);
    api.kill();
    process.exitCode = 1;
  });
  process.on('SIGINT', () => { api.kill(); if (site) site.kill(); process.exit(); });
  // Browser opening is done on the recipient computer, never during packaging.
} catch (err) {
  fs.writeFileSync(path.join(root, 'startup-error.txt'), String(err.stack));
  console.error('\nSTARTUP ERROR: ' + err.message);
  process.exitCode = 1;
}
}
main();
