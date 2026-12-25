/**
 * Zero-dependency static file server for the Stitch mockup pages.
 * Serves frontend/stitch-pages/ on http://localhost:3000 — matches the
 * backend's CORS_ORIGIN (backend/.env) so the browser is allowed to call
 * the real API on port 5000.
 *
 * Run: node server.js   (from the frontend/ directory)
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "stitch-pages");
const PORT = Number(process.env.FRONTEND_PORT || 3000);
// Read only the port, never send backend credentials to the browser.
let backendPort = process.env.BACKEND_PORT;
if (!backendPort) {
  try {
    const envFile = fs.readFileSync(path.join(__dirname, "../backend/.env"), "utf8");
    backendPort = envFile.match(/^\s*PORT\s*=\s*["']?(\d+)/m)?.[1];
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
}
backendPort = Number(backendPort || 5000);
if (!Number.isInteger(backendPort) || backendPort < 1 || backendPort > 65535) {
  throw new Error("BACKEND_PORT must be a valid TCP port.");
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
};

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(req.url.split("?")[0]);
  } catch {
    res.writeHead(400).end("Bad request");
    return;
  }
  if (urlPath.includes('\0') || /[\r\n]/.test(urlPath)) {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (urlPath === "/config.js") {
    // hostname comes from the browser, so this also works when accessing
    // the Mac from another device on the same LAN.
    res.writeHead(200, { "Content-Type": MIME[".js"], "Cache-Control": "no-store" });
    res.end(`window.VOTEGUARD_API_BASE = location.protocol + "//" + location.hostname + ":${backendPort}/api";`);
    return;
  }
  if (urlPath === "/") urlPath = "/home.html";

  // Never resolve outside ROOT — treat every request path as untrusted.
  const requested = path.normalize(path.join(ROOT, urlPath));
  if (requested !== ROOT && !requested.startsWith(ROOT + path.sep)) {
    res.writeHead(400).end("Bad request");
    return;
  }

  fs.readFile(requested, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found: " + urlPath);
      return;
    }
    const ext = path.extname(requested);
    if (ext === '.html' || ext === '.js') res.setHeader('Cache-Control', 'no-cache');
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`VoteGuard frontend mockups: http://localhost:${server.address().port}/home.html`);
  console.log(`(backend must be running separately on port ${backendPort} — cd ../backend && npm run dev)`);
});
