# Current Status

Last updated: 2026-10-29 (six-language UI, election controls, and Vercel/Render release)

## Latest update — translations, election controls, and deployment (2026-10-29)

- Expanded the shared dictionary and runtime for all six languages across the current site pages and dynamic messages. Vercel serves `frontend/stitch-pages`; its API config points to the Render backend and local preview keeps using the local backend.
- Booth voter rows show voter status without per-voter Start vote buttons. District and State officers can stop active elections in their scope. Only State can start a fresh round after closure; Station Admin cannot restart a closed round.
- Kept the remote strict-face backend and hardware/EVM changes from the current GitHub `main`; production face mode remains strict and demo reset remains disabled.
- Deployment is live: Vercel serves `https://your-voteguard-frontend.example`; Render serves `https://your-voteguard-backend.example`. Frontend production commit `87d4a56` fixes language controls on Vercel clean URLs. Backend commit `4471cde` is Live; Render correctly skipped the frontend-only follow-up commit.
- Verification: backend lint/build and all 23 suites / 195 tests passed; frontend build and all 16 frontend unit tests passed. Live browser checks confirmed all six homepage languages on both `/` and the clean `/home` route, language persistence into sign-in, and the selector only on the homepage. Render `/health` returned 200 and CORS preflight allowed the Vercel origin. Broader automated browser tests could not launch because this machine lacks Playwright Chromium; dashboard dynamic states were not manually exercised.
- Render’s free SQLite database is ephemeral and was reset by the backend redeploy; strict face mode and demo-reset-disabled settings remain in place.
- Production backend uses a free Render instance with ephemeral SQLite. A backend redeploy resets demo data; no persistent ballots, voter records, or biometric state should be expected to survive.

## Where things stand

- **Strict access and multilingual UI (2026-10-21, LOCAL; RELEASE BLOCKED).**
  Strict mode is now the default; sign-in requires password, explicit consent,
  strict server capability and an enrolled-face match. Parallel camera/model startup
  uses the shared quality checks; no demo fallback. Protected strict API actions
  reject password-only tokens. Results and CSV/PDF exports require a face-verified
  state administrator; station enrollment is limited to local booth officers.
  Added layered button lighting/pressed states, visible consent controls, six
  languages (420 exact strings each in Telugu/Tamil/Kannada/Malayalam; English fallback).
  South Indian text uses static machine-translation drafts; election-critical phrases
  were reviewed and corrected, but full native-speaker proofreading is still needed.
  The homepage switcher now uses larger 16px labels and 48px controls and remains visible
  on phones. Translation coverage/persistence/mobile browser test and 16 frontend
  regressions passed. The broad responsive/strict-login browser suites timed out when run
  together; rerun separately before release. No real biometric accuracy/liveness validation.
  Supabase creation returned the two-active-free-project limit (Harbor and Semester
  Console); no new project was created and neither existing project was altered.
  Do not deploy a frontend-only strict migration over the old hosted backend.
  Still required: durable backend storage, trusted initial account/enrollment
  provisioning, replacement of shared seeded credentials, privacy/retention controls
  and coordinated hosted EVM testing. No Git push or Vercel production deployment.

- **Role-switch credential fix (2026-10-20, local only).** Removed pre-filled
  credentials. Changing roles clears username/password and restores password
  masking. All 16 frontend regressions pass. Strict-face migration remains unfinished.

- **Product polish and bug fixes (2026-10-19, LOCAL ONLY).** Dedicated language
  preference region away from account actions, redesigned split sign-in workspace,
  shared teal console styling, clearer cards/forms/tables, Hindi labels and restored
  missing image/model/i18n/vendor assets. Removed fabricated COM/AES/certification
  labels. Backend readiness on sign-in can wait through cold starts without replaying
  POSTs. Fixed reproduced static-server null-byte crash and stale signed tokens
  retaining old roles/booth access; added authoritative scope checks, constant-time
  device-key comparison, noncached health and Vercel CORS in the Render blueprint.
  Local website: http://localhost:3000/officer-auth.html. No new Git push or cloud
  deployment. Free-host sleeping/ephemeral storage and online ESP32 HTTPS migration
  are separate, unresolved hosting/integration limits.

- **Physical test reported by friend (2026-10-19).** User reported multiple button
  votes succeeded locally; screenshot showed 5/5 votes and a used voter was blocked
  on re-entry. This verifies the reported local run, not hosted ESP32 compatibility
  or our own Arduino compilation. Current website work preserves the EVM protocol.

- **Use the FIXED friend kit (2026-10-18).** Original Windows kit hit npm's
  implicit node-gyp build and missing Visual Studio tools despite shipped SQLite
  prebuilds. `Downloads/Vision-Ballot-Friend-Test-FIXED.zip` suppresses install
  scripts and validates a real SQLite query. Fresh no-compiler installation and
  full isolated API/frontend vote checks passed; Windows/physical testing pending.
  Extract this replacement to a new directory, not over failed node_modules.

- **Friend Windows test kit (2026-10-18).** Created `Downloads/Vision-Ballot-Friend-Test.zip`
  with full backend sources/migrations/dependency lock, frontend assets, GPIO-button
  sketch and a Windows launcher. It can fetch checksum-verified portable Node 24,
  generate local secrets, create/seed a fresh demo DB, derive booth/IP and generate
  matching private firmware config. No original credentials, database or Git history
  included. Fresh isolated API/frontend/settings/duplicate/receipt/audit checks passed;
  Windows execution, Arduino compilation/upload and physical wiring remain unverified.

- **Demo camera login live (2026-10-17).** Vercel production now requires camera
  access plus the existing account password, with explicit demo/not-identity labels.
  No face detection, enrollment or descriptor upload in this login mode. It uses
  the existing backend simulated path; strict backend mode still refuses it.
  All four role flows, denied camera and wrong passwords passed browser tests;
  the production officer flow also passed with a fake camera and no biometric upload.
  Frontend-only deployment `dpl_Yo3NSmLZUZE5p3vZavvopNtLKgLv` preserves prior public
  assets from the live site; private settings/DBs and Git history were not uploaded.
  Rollback target: `vision-ballot-f965g2rfh-acme-117c.vercel.app`. No GitHub push.

- **Persistent local servers (2026-10-17).** User-level macOS LaunchAgents
  `com.tnitish.vision-ballot.backend` and `.frontend` run the compiled backend
  on 5050 and static frontend on 3000 independently of this chat. Both start at
  login and restart after exit; both recovered with HTTP 200 in a termination
  test. Logs: `~/Library/Logs/VisionBallot/`. Not available during sleep,
  shutdown, or logout. Backend source edits require build + service restart.
  Existing locally deleted images, i18n files, face models/vendor and index.html
  were preserved as found, not restored; these can affect the website's features.
  No commit or push performed.

- **Local ESP32 regression repairs (2026-10-15).** Idle ballots now refresh device
  presence, uncertain arm responses reconcile server state with Cancel available,
  and strict face check-in hands off to arming using a scoped two-minute server-side
  proof. The hardware receipt and EVM result response no longer expose the selected
  candidate. This is not full ballot secrecy: the existing vote table still links
  voter and candidate. Ignored firmware config was aligned with the current local
  backend and demo officer booth; reflash remains necessary on the actual board.
  Verified 160 backend tests, 9 frontend regressions, protocol-simulated device votes
  in Chrome, 88 responsive page/viewport checks, build/type-check and clean DB audit.
  No physical GPIO/WiFi test or firmware compile. Breadboard pin map is still needed;
  supplied sketch currently accepts Serial Monitor input only. No commit/push until
  user approval. Prior Git history contains literal WiFi credentials; rotate affected
  credentials and decide on history cleanup separately before publishing again.

- **Responsive frontend (2026-10-13, local preview).** All 11 pages share a
  phone navigation drawer and a laptop sidebar, safe header offsets, 44px
  buttons, keyboard focus handling, locally scrolling tables, and dialogs
  that fit short viewports. The language switcher no longer covers account
  controls. Phone booth statistics and the main vote action are compact.
  Tailwind is compiled locally into `app.css`; no runtime CDN compiler is
  loaded. Dashboard polling pauses in hidden tabs. Build/test instructions
  are in `frontend/README.md`. Changes remain local for review.

- **ESP32 connection fixes (2026-10-13).** Fixed the split between a browser
  arming Render and firmware sending votes to the Mac; local frontend now
  uses the actual backend port. Added authenticated device/booth heartbeat,
  connection retry diagnostics, retained vote results, safe sequential browser
  polling, and visible cancel failures. Existing firmware settings are kept in
  ignored `config.local.h`. See `HARDWARE_EVM.md` for setup and limitations.
  Backend: 157 tests, type-check, build, database audit pass. Frontend:
  regression tests and real Chrome hardware-vote flow pass. No physical board
  or Arduino compiler was available; those checks remain pending.

- **4-level query escalation hierarchy (2026-09-11).** Queries now flow Booth Officer
  (Level 4) → Admin/"Station Administrator" (Level 3) → District Election Officer (Level 2) →
  State Administrative Election Officer (Level 1) → the (unimplemented) Technical Team, a
  terminal escalation with no real login. Two new roles/logins:
  `deo01`/`District@123` (Level 2, scoped to "Vijayawada District") and
  `saeo01`/`State@123` (Level 1, state-wide, only one exists). Every query now carries a full
  audit trail (`query_events`: RAISED/FORWARDED/RESOLVED/ESCALATED_TO_TECH, who, from/to level,
  optional note) — see the shared `query-console.html` (used by Levels 3/2/1 alike) for the
  "View Timeline" UI. Level 4 (Booth Officer) can only raise and watch status now — the
  "officers can resolve their own booth's queries" capability from 2026-09-09 (see "Done"
  below) was removed on both backend and frontend since it directly contradicted this new rule.
  ADMIN/BOOTH_OFFICER's non-query behavior (auth, election, vote, dashboards) is unchanged.
  `npm run lint && npm test && npm run db:audit` all clean (69/69 tests). Full breakdown,
  including three deliberate simplifications, in CHANGELOG.md's 2026-09-11 entry.
  **This is local + committed only** — no Render/Netlify redeploy was done in this pass (see
  that changelog entry's last bullet); the usual manual Netlify Drop step still applies once
  this is pushed live.
- **Previous page (2026-09-11): `vote-ballot.html`.** Replaced the mockup Stitch export Nitish
  sent for the "after Start Vote" screen with a fully wired page — real voter verification,
  real candidate list, real cast-vote call, real blocked/success states, no fabricated data.
  `officer-booth-dashboard.html`'s "Start Vote" button now just prompts for a voter ID and
  navigates there instead of running the old inline `prompt()`-chain flow. Synced to the repo
  and the Netlify staging folder — **needs a re-drag onto Netlify Drop to go live**, then a real
  end-to-end test (start election, start vote, cast, confirm duplicate-vote block). See
  CHANGELOG.md 2026-09-11 entry.
- **Frontend is live (2026-09-10): https://your-netlify-frontend.example.** Deployed via
  manual Netlify Drop (drag-and-drop, since Chrome file-upload automation can't reach the
  user's real filesystem — confirmed hard limitation, see CHANGELOG.md). Home page redesigned
  per Nitish's feedback: full-bleed hero image, more scroll content, decluttered sections, and
  the "flash of the wrong page before redirecting to sign-in" bug fixed (auth check now runs
  synchronously at the very top of `<head>`, before the page body ever paints).
- **Backend is live (2026-09-10): https://your-voteguard-backend.example — `/health`
  confirmed responding `{"status":"ok"}`.** Repo pushed to a private GitHub repo
  (`nitish496/vision-ballot`) via a manually-implemented OAuth device-flow (the sandboxed
  environment can't do raw SSH/`gh auth login` reliably — see CHANGELOG.md). Getting here took
  5 real, sequentially-discovered deploy failures, each found by actually reading build/runtime
  logs rather than trusting a green summary: free-tier Render doesn't support persistent disks
  (Nitish's call: stay free, accept data resets — `seed-if-empty` now seeds automatically and
  idempotently on every boot so the demo login is always there); a newer `tsc` on Render
  rejected `tsconfig.json`'s `moduleResolution`/`baseUrl`/`paths`; the production build was
  compiling `tests/` and hitting a devDependency-resolution quirk there; `@types/*` packages
  needed to compile `src/` weren't reliably present either (moved into `dependencies`, matching
  existing `@types/pdfkit` precedent); and `DATABASE_URL` pointed at a `./data/` directory that
  never got created (flattened to `file:./voteguard.db`). Full blow-by-blow in CHANGELOG.md.
  `render.yaml`'s `CORS_ORIGIN` and the frontend's `config.js` `VOTEGUARD_API_BASE` are now wired
  to each other's real URLs. **Next: Nitish needs to re-drag the `voteguard-netlify-deploy`
  folder onto Netlify Drop** (same manual step as before, Chrome file-upload still can't reach
  the local filesystem) so the live frontend picks up the real backend URL, then verify
  `admin01`/`officer01` login end-to-end. Full step-by-step, including the "always demo on a
  freshly-booted instance" caveat from staying on Render's free tier, is in
  `docs/DEPLOYMENT.md`.
- **Frontend has a real "protected going forward" guarantee, same as the backend
  (2026-09-09).** Per Nitish's request to "test every single button," every clickable element
  across all 6 pages was inventoried and exercised with a real Playwright end-to-end suite at
  `e2e/` — boots the actual backend+frontend together, no mocking, 40 tests across 6 spec files
  (see `e2e/README.md`). This found and fixed 3 more real bugs beyond the earlier frontend debug
  pass: dead "Lock Session" buttons on `home.html`/`about-hardware.html` (replaced with a real
  sign-in link), a never-wired logout button on `live-results.html` (now works), and stale
  "Frontend: In Progress" status text on `about-hardware.html` (now "Built & Tested"). Also a
  backend companion fix found via these tests: `adminDashboard()` now returns the real
  constituency name instead of a raw UUID. Full suite passes 40/40 (run twice clean), alongside
  the backend's 54/54 Jest tests and a clean `tsc --noEmit` — see CHANGELOG.md 2026-09-09 "Real
  end-to-end test suite" entry for the complete breakdown, including the login-rate-limiter
  finding and how the suite was adapted to respect it rather than weaken it. **This closes out
  the button-testing request. Next per Nitish's explicit ordering: Netlify/Vercel deployment
  fixes** — not started, pending confirmation with Nitish given how ambiguous his last
  instruction was.

- **Backend (VoteGuard): built, reviewed, and hardened — Opus-level security pass done
  (2026-09-09).** Full spec implemented — auth (login + enforced face-verification gate),
  election lifecycle, voter verification, transactional vote recording with duplicate
  protection at both app and DB level, dashboards, queries, results with winner/tie handling,
  CSV/PDF export, audit logging, SSE live events, the Arduino integration abstraction
  (dev-only simulated route), and a dev-only election reset so the demo can be replayed.
  Database has its own integrity-audit and cleanup tooling (`npm run db:audit` / `db:vacuum` /
  `db:clean`). Just went through a from-scratch adversarial security pass per Nitish's explicit
  "debug everything, even minute details" request — every source file re-read, 4 real fixes
  applied (username-enumeration timing leak, weak JWT_SECRET floor, missing general rate
  limiter, `qs` CVEs) — see CHANGELOG.md 2026-09-09 entry for the full breakdown. 54/54 tests
  passing, 0 `npm audit` vulnerabilities in production deps, `db:audit` clean. **This phase is
  done — next is the frontend debug pass, then Netlify/Vercel deployment fixes, in that order
  per Nitish's explicit instruction.**
- **Frontend: wired to the real backend end-to-end, and just went through its own Opus-level
  debug pass (2026-09-09).** All 6 pages (3 from Nitish's Stitch exports, 3 built to match)
  make real API calls — login, face-verify, election lifecycle, verify+cast vote, dashboards,
  queries, results/export — see "Frontend page inventory" below and CHANGELOG.md for the full
  breakdown. This pass found and fixed a real XSS (unescaped query text rendered via
  `innerHTML`), two fake un-wired buttons left over from the Stitch export (fired a canned
  `alert()` instead of calling the real API), several fabricated stats on the officer dashboard
  that never matched real data, a broken link, and a cross-browser bug — see CHANGELOG.md
  2026-09-09 "Frontend debug pass" entry. 54/54 backend tests still passing. **This phase is
  done — next is the Netlify/Vercel deployment fixes, per Nitish's explicit ordering.** Still
  the raw HTML/vanilla-JS shell, not yet ported to the originally-planned Next.js app — see
  "Known gaps" below.
  **Still open, content-honesty only, not bugs**: the home page's "About VoteGuard" section and
  footer contain fabricated real-sounding org details (a street address, toll-free number,
  "ISO/IEC 27001 Certified" / "WCAG 2.1 AAA Compliant" badges, social handles); and a static
  "COM3:9600" / "AES-256" badge in the shared header (admin, results, officer, and about-hardware
  pages) implies a live serial connection to real EVM hardware that doesn't exist. Both are
  Stitch-invented placeholder content that, per this project's own prototype-boundary rule,
  shouldn't ship as-is on anything shown to judges/viewers as if real. Left untouched pending
  Nitish's call on whether to swap in clearly-fictional/demo versions.
- **ORM swap**: spec called for Prisma; this sandbox's network blocks Prisma's engine-binary
  download, so the backend uses Drizzle ORM + better-sqlite3 instead. Documented in
  ARCHITECTURE.md and backend/README.md. Worth knowing if this ever needs to run somewhere
  Prisma's binaries ARE reachable — could revisit then, but no reason to unless it matters.

## Done

- Project docs scaffolded (CLAUDE.md, BACKGROUND.md, ARCHITECTURE.md, CONVENTIONS.md,
  CHANGELOG.md, STATUS.md, MODEL_GUIDE.md).
- Full VoteGuard backend at `backend/`: schema, migrations, seed data, all endpoints from the
  spec, test suite, README with API reference.
- **Opus review pass (2026-09-07)**: found and fixed 5 real bugs (see CHANGELOG.md), added a
  dev-only election reset endpoint.
- **Face verification is now enforced, not just supported (2026-09-07)**: a Booth Officer
  cannot verify a voter or cast a vote until they've successfully called
  `POST /api/auth/face-verify` — see CHANGELOG.md for the mechanism (a JWT claim only that
  endpoint can set). This resolves the open decision noted below.
- **Database audit/cleanup tooling added (2026-09-07)**: `src/db/audit.ts` checks structural
  integrity, referential integrity (re-verified independently of the schema, not just trusted),
  and logical consistency (hasVoted/Vote-row agreement, election status/timestamp agreement,
  constituency-scoping agreement). Verified against deliberately corrupted test data before
  being trusted against the real `dev.db`, which is currently clean.

## Blocked / pending from Nitish

- Open question from earlier: whether Aadhaar/biometric integration should ever be more than
  visually described — current backend treats face verification as clearly-labeled prototype
  simulation, matching the spec's own prototype-boundary rules. No action needed unless Nitish
  wants to change this.
- Nothing else blocking — backend is usable as-is for frontend development.
- Content-honesty items awaiting Nitish's call (home page fabricated org details, hardware
  "COM3:9600"/"AES-256" badge) — see "Where things stand" above. Not bugs, just a product
  decision on whether to swap in clearly-fictional placeholder content.
- **Resolved (2026-09-10)**: the Netlify/Vercel architectural blocker above is handled —
  backend goes to Render (real server + persistent disk, keeps SQLite as-is, smaller/safer
  change than a Postgres migration) and frontend to Netlify. See `docs/DEPLOYMENT.md`. The
  Postgres-migration path is still available later if there's ever a real reason to want
  everything on one platform, but wasn't necessary for "get this live."

## Not started

- Frontend (Stitch design in progress, on Nitish's side)
- Real Arduino hardware integration (abstraction is in place and ready for it — see
  backend/README.md "Arduino integration abstraction")
- Swagger/OpenAPI spec (README API table currently satisfies the doc requirement; could add
  formal OpenAPI later if useful for the viva)

## Next agent should

1. Read this file + CLAUDE.md + `backend/README.md` before touching backend code.
2. If asked to extend the backend, follow the existing patterns (validator → controller →
   service → repository) rather than introducing a new style.
3. Remember the face-verification gate: any new route that lets a Booth Officer act on a voter
   or a vote should probably sit behind `requireFaceVerified` too — check
   `src/middleware/requireFaceVerified.middleware.ts` before assuming a plain login token is
   enough.
4. If a real Arduino gets wired up, implement `EVMAdapter` (see backend/src/evm/EVMAdapter.ts)
   rather than routing hardware events through a new path.
5. Run `npm run db:audit` after any change that touches vote recording, election state, or the
   schema — it's cheap and catches the class of bug a unit test can miss (state that's locally
   valid at every write but globally inconsistent).

## Frontend page inventory (as of 2026-09-09)

All 6 pages in `frontend/stitch-pages/`, sharing one Tailwind design-token system, **now wired
to the real backend** (see CHANGELOG.md for the full integration entry):
- `home.html` (Stitch) — public landing page; CTA links to real sign-in
- `officer-auth.html` (Stitch, fixed a real unclosed-div bug) — real login + face-verify
- `officer-booth-dashboard.html` (Stitch) — real booth stats, real verify+cast-vote flow
- `admin-control-center.html` (agent-built, matching style) — real election controls, booth
  vote-share table, open-query count card linking to `query-console.html`
- `query-console.html` (agent-built, added 2026-09-11) — shared by ADMIN,
  DISTRICT_ELECTION_OFFICER, and STATE_ADMIN_ELECTION_OFFICER alike: role-scoped query
  inbox, raise/forward/resolve, expandable per-query timeline
- `live-results.html` (agent-built, matching style) — real results (or honest "not available"
  state), real CSV/PDF export
- `about-hardware.html` (agent-built, matching style) — static, honest prototype disclosure
- `voteguard-api.js` — shared fetch client (session, all API calls, never throws)
- `server.js` — zero-dep static server on :3000 (matches backend CORS_ORIGIN)

Run it: `cd backend && npm run dev` (port 5000), then `cd frontend && node server.js` (port
3000), open http://localhost:3000/home.html. Demo logins: `admin01` / `Admin@123`,
`officer01` / `Officer@123`, `deo01` / `District@123`, `saeo01` / `State@123`.

Known gaps: no SSE (polls every 8s instead — EventSource can't send the Authorization header
this API requires); vote-casting flow uses `prompt()`/`confirm()` for input since this is
still the raw Stitch HTML, not a component framework.

**Officer features from a friend's flowchart (2026-09-09)**: Booth Officers look up a voter's
status by voter ID without ever seeing who they voted for, and see their own name/booth info
in the dashboard header — both still true. The "Booth Officers can resolve their own booth's
queries" capability from that same pass was **removed on 2026-09-11** — it directly
contradicted the 4-level hierarchy's rule that only Levels 3/2/1 resolve/forward queries; see
that entry above and CHANGELOG.md. "Tallying" in the original sketch = the existing Admin role
(Level 3 in the new hierarchy), confirmed with Nitish — no separate "tallying" role was added.
# Current verification note — 2026-10-21

- Local strict-face mode now has an opt-in, loopback-only read-only preview command (`cd backend && npm run dev:preview`). Normal `npm run dev` and hosted configuration remain strict.
- Password-only preview sessions may inspect role-scoped pages; voting, enrollment, voter checks, results, and write requests remain face-gated.
- Regression coverage added for preview authorization. Real face matching still needs enrolled reference photos and should be validated against those people before relying on it.
- Verification: backend TypeScript check and all 23 backend suites/191 tests passed; all 16 frontend unit tests passed; 19 Chrome sign-in/product checks passed; responsive checks covered 88 page/viewport combinations.
- This update is local only; no GitHub push or Vercel deployment was made.
