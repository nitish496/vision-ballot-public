# Vision Ballot frontend

Run `npm ci`, then `npm run dev` and open http://localhost:3000.
Run the backend separately (`cd backend && npm run dev` from the repository
root). The local server reads the backend port and supplies `config.js`.
To open the website on a phone, use the Mac's LAN IP on port 3000 while both
devices are on the same WiFi. Camera features require a secure context
(HTTPS or localhost); plain LAN HTTP does not provide browser camera access.

## Responsive layout and styles

All pages use `stitch-pages/responsive.css`, `product.css`, and `site-shell.js`.
The shell uses a navigation drawer below 1024px, a sidebar above 1024px,
44px controls, keyboard focus handling, reduced-motion support, and locally
scrollable tables. The language switcher has a dedicated preference area:
sidebar on workspace pages, above the form on sign-in, and a separate rail
on public pages. It never shares the sign-in/sign-out action group.

The sign-in page performs one shared health check that can wait up to 75
seconds through a cold start. It is not a keep-alive or an uptime guarantee.
Votes/POSTs are never replayed automatically after a timeout. The backend's
free-host storage/sleep limitations still apply.

The original shared palette/type/spacing tokens live in `tailwind.config.cjs`.
`npm run build` generates `stitch-pages/app.css`; rebuild it when adding or
changing Tailwind classes in HTML or JS. It is checked in so the existing
static Netlify/Vercel deployment directories can serve it without a Node
runtime or CDN compiler. Keep `home.html` and `index.html` in sync.

## Verification

- `npm test`: frontend connection, polling, cancellation, and recovery tests.
- `npm run build`: compile the local stylesheet.
- `npx playwright install chromium`, then `npm run test:browser`: real-browser
  voting regression and all 11 pages at 320, 375, 430, 768, 844 (landscape),
  1024, 1366, and 1440px. Tests use a temporary database and never reset dev.db.
  Build the backend first (`cd backend && npm run build`). Set `CHROME_PATH`
  to a local Chrome executable if using an installed browser instead.
