/**
 * Deployment config — the one thing that has to change between "running on
 * my machine" and "running on the internet."
 *
 * Local dev: run `node frontend/server.js`; it supplies the actual backend
 * PORT from backend/.env. Static localhost hosting defaults to port 5050.
 *
 * Deployed (e.g. this site on Netlify, backend on Render/Railway/etc.):
 * set this to your backend's real URL, including "/api" and no trailing
 * slash. Example:
 *   window.VOTEGUARD_API_BASE = "https://voteguard-backend.onrender.com/api";
 */
// server.js supplies the actual backend PORT for local hardware demos.
// Hosted requests use the Vercel same-origin proxy configured in vercel.json.
// This avoids browser-to-Render cross-origin failures and keeps API traffic
// on the same origin as the site.
window.VOTEGUARD_API_BASE = window.VOTEGUARD_API_BASE ||
  (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
    ? `${location.protocol}//${location.hostname}:5050/api`
    : "/api");
