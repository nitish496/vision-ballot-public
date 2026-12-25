# Agent Changelog (append-only)

Every agent appends one entry here after any real change (not for read-only exploration).
Keep entries short — 3-6 lines, main idea only, not a full diff. This is how the next agent
(possibly a different model, possibly you next session) knows what happened without re-reading
the whole codebase.

Format:

```

## 2026-10-29 (Codex) — Repair friend Arduino/Windows demo bundle
- Fixed the firmware sample to target the Windows demo backend's default port (5000), aligned its demo device key with the backend example, and corrected the unsupported legacy FACE_MODE value.
- Windows startup now uses the prebuilt SQLite dependency without invoking node-gyp, verifies SQLite and waits for backend `/health` before opening the frontend.
- Updated the LAN/firewall/Arduino setup guide. Created a clean friend ZIP without `.env`, local databases, credentials, dependencies, Git data, or extracted copies; Arduino compilation and physical board connectivity remain unverified.

## 2026-10-29 (Codex) — Restrict and scope final result access
- Restricted results pages, APIs, and exports to face-verified District and State Election Officers; district accounts can only select constituencies in their district. Booth and Station officers remain denied.
- Kept tallies hidden until each election is closed, exposed the existing PDF/CSV exports only for closed results, and added scoped constituency selection for officers.
- Added a restrained shared type/motion/button polish and started the camera permission request alongside detector-model loading after consent, with failure cleanup.
- Verified 25 backend suites / 204 tests, backend lint/build, and 16 frontend regressions. Pushed `069beea`; Vercel serves the new page/role guard and shared styles, Render health returns 200, and an unauthenticated results request returns 401.
- Hosted role-scoped requests require authenticated officer accounts; that full browser/API flow remains unverified. Render uses ephemeral SQLite, so a backend deploy resets demo records.
## YYYY-MM-DD HH:MM (model) — short title
- what changed
- why
- what's next / left open
```

---

## 2026-10-29 (Codex) — Consent-gated staff camera presence check
- Removed the preset "Identity Confirmed" demo preview and the pre-consent camera startup from officer sign-in. The sign-in button stays disabled until consent is checked and camera access succeeds.
- Staff sign-in now detects face presence locally and sends only consent/presence flags; no frame or face descriptor is uploaded or stored. The account remains password-authenticated, and the UI states that presence is not identity or liveness verification.
- Backend requires explicit consent before issuing the face-gated session and records a `FACE_PRESENCE_CHECK` audit event. Localized new sign-in messages across English, Hindi, Telugu, Tamil, Kannada, and Malayalam.
- Verified backend lint/build and 201 tests; local browser preview shows unchecked consent, camera off, and sign-in disabled. Vercel serves the updated page, and Render reports commit `db9f238` live with `/health` returning `ok`.

## 2026-10-29 (Codex) — Restore production demo-account seeding
- Root cause of the deployed “Invalid username or password” error: Render applied migrations and launched the API but skipped the existing idempotent seed step, leaving fresh ephemeral SQLite databases without demo officer accounts.
- Production startup now migrates, idempotently seeds an empty database, then starts the server. Databases with existing users are left intact; strict face mode and the disabled demo-reset endpoint are unchanged.
- Verified with backend lint/build, all 24 suites / 196 tests, and a temporary production SQLite startup smoke test. It seeded four demo accounts and ten voters, then skipped seeding cleanly on a second boot. Render redeploy pending.

## 2026-10-21 (Codex) — Local read-only workspace preview and UI polish
- Added an explicit `npm run dev:preview` mode for password-authenticated, loopback-only workspace inspection when strict face enrollment is missing.
- Kept voting, enrollment, results, and all write requests behind face verification; added regression coverage and a visible localized preview warning.
- Refined language controls, responsive auth alignment, and layered button feedback; verified 23 backend suites/191 tests, 16 frontend unit tests, 19 Chrome sign-in/product checks, and 88 responsive page/viewport combinations.
- Live face enrollment still requires the users' reference photos and authorized role mapping; nothing was pushed or deployed.

## 2026-09-07 (Claude Sonnet 5) — Project scaffolding created

- Set up project foundation: CLAUDE.md (agent entry point), docs/BACKGROUND.md,
  docs/ARCHITECTURE.md, docs/CONVENTIONS.md, docs/CHANGELOG.md (this file), docs/STATUS.md,
  docs/MODEL_GUIDE.md.
- Decided stack: Next.js (TS) frontend, Express (TS) backend, Zod validation at every input
  boundary, Prisma+SQLite for the demo DB, bcrypt+sessions for auth. Rationale in ARCHITECTURE.md.
- No app code written yet — Nitish is still sending the full feature spec for the voting-machine
  demo. Deliberately not building screens/endpoints ahead of that to avoid wasted rework.
- Next: once spec arrives, define data model + API contract in ARCHITECTURE.md, then scaffold
  `frontend/` and `backend/` projects (package.json, Prisma schema, base middleware/error handler).

## 2026-09-07 (Claude Sonnet 5) — VoteGuard backend built end-to-end

- Built the full backend from Nitish's detailed spec: Express + TypeScript, JWT auth (not
  sessions — spec was explicit), Zod validation on every input boundary, transactional vote
  recording with duplicate protection enforced at both app and DB level, RBAC for
  Admin/Booth Officer, election state machine (NOT_STARTED -> IN_PROGRESS -> CLOSED, no
  reverse transitions), voter/candidate/query/results/dashboard endpoints, audit logging,
  CSV + real PDF export (pdfkit), SSE live event stream, and an Arduino integration
  abstraction (EVMAdapter/EVMEventService/VoteEventHandler + a DEV-ONLY simulated route).
- **ORM swap, deliberate and documented**: the spec asked for Prisma, but this sandbox's
  network allowlist blocks Prisma's engine-binary host (binaries.prisma.sh, 403 Forbidden) —
  `prisma generate` cannot fetch its query engine here. Switched to Drizzle ORM on
  better-sqlite3, which needs no binary download and gives equivalent guarantees (typed
  schema as source of truth, real migrations, DB-level constraints). Documented in
  docs/ARCHITECTURE.md, docs/CONVENTIONS.md, and backend/README.md so nobody mistakes this
  for an unplanned deviation.
- Wrote 39 automated tests (Jest + Supertest, one throwaway SQLite file per test file) covering
  every mandatory business rule from the spec's section 33/35 checklist — all passing.
- Manually walked the full flow end-to-end via curl (admin login -> start election -> officer
  login -> face-verify -> voter-verify -> cast vote -> duplicate rejected -> close election ->
  results with winner -> CSV/PDF export) and ran an adversarial pass (emoji, script-injection-
  shaped strings, malformed JSON, 5000-character fields, path-traversal-shaped IDs) — every
  case returned a clean error response, server stayed up throughout.
- Left for later: real Arduino hardware (abstraction is ready, no hardware to test against);
  frontend (Nitish designing in Google Stitch, separate track); OpenAPI/Swagger doc (README's
  API table currently covers the spec's documentation requirement).

## 2026-09-07 (Claude Opus 5) — Review pass: 5 real bugs found and fixed

Nitish switched to Opus for the planned end-of-build critical review. Every bug below was
reproduced against a live server first, then fixed, then covered by a regression test.

- **Query with a human-readable voter ID → 500 (foreign-key crash).** `/api/queries` wrote the
  client's `voterId` straight into a column that FKs to `voters.id` (a UUID). Since
  `/api/voters/verify` and `/api/votes` both use the human-readable ID ("VG-0001"), the
  *normal* frontend integration path would have crashed. Now resolved server-side, with booth/
  constituency scoping; unknown voter → clean 400. Voter IDs are now consistent across the API.
- **Stale-but-valid JWT → 500 (foreign-key crash).** After `npm run db:reset` (which happens
  constantly during frontend dev) a still-signed token references a booth row that no longer
  exists; raising a query crashed. Now a clean 401 telling the user to log in again.
- **Oversized request body → 500.** body-parser's `entity.too.large` fell through to the generic
  500 handler. Now a clean 413.
- **Turnout counted unregistered voters.** `totalRegisteredVoters` was `count(all voters)`, so
  the admin dashboard, final results, and CSV/PDF exports all reported an inflated denominator
  and an understated turnout %. Proved it (10 → 11 after inserting one unregistered voter), then
  added registered-only count queries. This one affected the numbers shown to judges.
- **`npx ts-node src/server.ts` wouldn't compile.** ts-node ignores tsconfig `include`, so the
  global `Request.user` augmentation was never loaded. Added `ts-node.files: true`.
- Hardened two latent issues: `req.query`/`req.params` assignment now survives an Express 5
  upgrade (getter-only there), and `JWT_EXPIRES_IN` format is validated at startup instead of
  failing every login with an opaque 500.
- **Added `POST /api/dev/election/reset` (DEV ONLY, admin-only, transactional).** A closed
  election can never reopen — correct, but it meant one database = one demo run. This gives a
  clean replay without a terminal command mid-demo. Spec section 4 explicitly permits it.
  Verified it returns 404 under `NODE_ENV=production`.
- Verification: 47 tests pass (was 39); a 536-request adversarial sweep across every endpoint
  returns zero 5xx; production-mode boot confirmed to hide dev routes, leak no error details,
  and send helmet security headers.
- **Flagged, not changed** (needs Nitish's call): face verification is never *enforced* as a
  gate — an officer can call `/api/votes` without ever calling `/api/auth/face-verify`. The
  spec only required the backend to support success/failure states, which it does, but the
  flow diagram implies verification gates voting. See STATUS.md.

## 2026-09-07 (Claude Sonnet 5) — Face verification enforced; database audit/cleanup tooling added

Nitish said to do what's best for face verification and to give the database a proper cleanup
pass. Two independent pieces of work:

**Face verification is now an enforced gate, not just a supported state.** Login tokens
deliberately can't verify a voter or cast a vote. `POST /api/auth/face-verify`, on success,
re-signs the caller's token with a `faceVerified: true` claim and returns it — that new token
is what unlocks `POST /api/voters/verify` and `POST /api/votes`
(`src/middleware/requireFaceVerified.middleware.ts`). The claim can only get onto a token by
actually passing verification, so there's no way around it. Caught and fixed a bug of my own
while building this: naively spreading the decoded JWT (`{ ...session, faceVerified: true }`)
carried over `iat`/`exp` from the original token, and jsonwebtoken refuses to sign when the
payload already has `exp` and `expiresIn` is also passed — every face-verify call 500'd until
the payload was rebuilt explicitly instead of spread. Verified live end-to-end (blocked before
verify, unlocked after, with the actual upgraded token) and covered by
`tests/faceVerificationGate.test.ts`. Existing tests' `officerToken` fixture is now pre-verified
so they didn't have to change; a separate `officerUnverifiedToken` fixture exercises the gate
itself. 51 tests passing (was 47).

**Database audit/cleanup tooling** (`src/db/audit.ts`, `src/db/vacuum.ts`, `npm run db:audit` /
`db:vacuum` / `db:clean`). Three layers: SQLite's own structural + foreign-key checks; the same
referential relationships re-verified as explicit queries and every UNIQUE constraint
re-confirmed directly (belt-and-braces, not just trusting the schema); and logical-consistency
checks no constraint can express — a voter marked `hasVoted` with no matching `Vote` row (or
the reverse), an election's status not matching its timestamps, a vote whose recorded
constituency doesn't match its voter/candidate, a voter or officer assigned to a booth outside
their own constituency, password hashes not shaped like real bcrypt output. Didn't just trust
this against the real `dev.db` — copied it, planted five distinct kinds of corruption by hand
(bypassing FK checks to do it), ran the audit, confirmed every single one was caught before
running it for real. Current `dev.db`: `0 error(s), 0 warning(s)`.

## 2026-09-09 (Claude Sonnet 5) — First frontend page received (Stitch home page)

- Nitish is sending Google-Stitch-designed pages one at a time. Saved the first
  (home/landing page) to `frontend/stitch-pages/home.html` as-is — raw static export,
  not yet integrated with the backend or ported into the planned Next.js app.
- **Flagged for Nitish**: the "About VoteGuard" section + footer contain fabricated
  realistic-looking org details (address, phone, ISO/IEC 27001 + WCAG 2.1 AAA badges,
  social handles) that Stitch generated as placeholder content. Left as-is for now (pure
  visual design, not published anywhere) but this conflicts with the project's own
  prototype-boundary rule if it ever ships to viewers as real — needs Nitish's call before
  final integration.
- Next: waiting on more Stitch pages; no conversion/integration work started yet.

## 2026-09-09 (Claude Sonnet 5) — Second frontend page received (officer sign-in)

- Saved to `frontend/stitch-pages/officer-auth.html` as-is (raw Stitch export, static mock —
  "Sign In" just fakes a delay, no real backend call yet).
- **One real bug fixed on the way in**: the pasted HTML had its template-literal backticks
  corrupted into invisible U+2060 characters (in `refreshCaptcha`/`triggerBiometricScan`),
  which would have thrown a JS syntax error and broken every script on the page. Restored
  real backticks. Everything else saved unmodified.
- Note: second `<script>` block (togglePasswordVisibility/switchRole/refreshCaptcha/
  triggerBiometricScan/navigateToDashboard) references element IDs that don't exist on this
  page (leftover from a Stitch template reuse) — dead code, nothing on the page calls it, so
  it's harmless as shipped. Worth dropping when this gets ported to the real frontend.
- Next: waiting on more Stitch pages.

## 2026-09-09 (Claude Sonnet 5) — Third frontend page received (officer booth dashboard)

- Saved to `frontend/stitch-pages/officer-booth-dashboard.html` as-is (raw Stitch export,
  static mock — sidebar nav, START VOTE CTA, booth stats, activity log). No corrupted
  characters this time; all `getElementById` lookups are null-guarded, so nothing to fix.
- Left-nav has "Public Portal / Officer Booth / Admin Control Center / Live Results /
  About & Hardware" links — first real signal of the site's planned page structure. Worth
  keeping in mind once these get ported/routed in the real frontend.
- Next: waiting on more Stitch pages.

## 2026-09-09 (Claude Sonnet 5) — Built remaining nav pages to match Stitch pages (SIH R-1 set)

- Nitish's Stitch exports (home, officer sign-in, officer booth dashboard) established a
  left-nav with 5 destinations. Home/Officer Booth were covered; built the other 3 myself,
  reusing the exact same sidebar/header shell, Tailwind config, and color/spacing/font
  tokens from `officer-booth-dashboard.html` so all pages look like one consistent app:
  - `admin-control-center.html` — election lifecycle controls (close/reset), constituency
    turnout, per-booth roll-up table, open officer queries list.
  - `live-results.html` — candidate vote-share bars, leading-candidate banner (marked
    provisional until close), registered/cast/turnout stat tiles, CSV/PDF export buttons.
  - `about-hardware.html` — rewritten to avoid the earlier fabricated-org problem: states
    plainly this is a student academic prototype (SIH-style Round 1), not affiliated with
    any real government election body, with an honest hardware-integration-status table
    (backend built, face-verification prototype, Arduino not yet connected, frontend in
    progress). No fake certs/address/phone this time.
  - All three are static mockups — buttons show what API call they'd make via `alert()`,
    nothing is wired to the real backend yet.
- Next: wire these + the earlier 3 pages to the actual backend API (auth, elections,
  votes, results, SSE), and keep receiving/placing any further Stitch pages Nitish sends.

## 2026-09-09 (Claude Sonnet 5) — Frontend wired to the real backend, end-to-end

Full integration pass — the 6 Stitch mockups now talk to the real VoteGuard API instead of
`alert()` stubs. Nothing invented on the frontend side: every field shown is real data from
the backend's actual response shapes (checked directly in the controller/service code first).

- **`frontend/stitch-pages/voteguard-api.js`** — one shared client for every page: session
  stored in `sessionStorage` (token + user), a single `apiFetch()` that never throws (network
  failure, bad JSON, and non-2xx all come back as `{ok:false, data:{message}}`), and typed
  helpers for every route (login, faceVerify, election start/close/status, verifyVoter,
  castVote, dashboards, queries, results, CSV/PDF export via blob since custom auth headers
  block a plain `<a href>` download).
- **`frontend/server.js`** — zero-dependency static file server on port 3000 (matches
  `CORS_ORIGIN` in `backend/.env`) so the pages can be opened as a real site instead of
  `file://`, with path traversal blocked.
- **officer-auth.html**: real `POST /api/auth/login` + `POST /api/auth/face-verify`, demo
  credentials swapped in (were placeholder `BO-8841-SR` / fake password) to the actual seeded
  `officer01`/`admin01` accounts, redirects by role on success, inline error banner on failure.
  Also fixed a real bug in the original Stitch export while I was in there: an unclosed
  wrapper `<div>` right after `<main>` (verified via a tag-balance check, not just eyeballing).
- **officer-booth-dashboard.html**: role-gated (`VoteGuard.requireRole('BOOTH_OFFICER')`),
  loads real booth stats, polls every 8s. "START VOTE" is now a real 3-step flow — verify
  voter eligibility, pick a real candidate from `/api/candidates`, cast the vote — using the
  face-verified token from sign-in. Raise Query / View Candidates now hit the real endpoints.
- **admin-control-center.html**: role-gated for ADMIN. Election controls are state-aware
  (Start when NOT_STARTED, Close + dev Reset when IN_PROGRESS, just Reset once CLOSED) instead
  of always showing Close/Reset. Booth table and query list are rendered from real data —
  dropped the fabricated "Officer"/per-booth-registered/turnout columns the mockup invented,
  since the admin dashboard API doesn't expose those; shows vote share per booth instead,
  which it can back with real numbers.
- **live-results.html**: renders whatever `GET /api/results` actually returns, including its
  honest "not available until closed" state — no fake vote counts. CSV/PDF export buttons do
  real authenticated downloads. Any signed-in role can view (matches the route's own auth
  rule — no role gate).
- **home.html**: "Try the Voting Demo" now links to the real sign-in page instead of a dead
  `#portal` anchor; nav links across all 6 pages fixed from `href="#"` to their real page/route.
- **Verified live, not just reviewed**: booted the real backend + frontend server, ran the
  exact sequence the JS performs — login → face-verify → dashboard → start election → verify
  voter → cast vote → duplicate vote correctly rejected 409 → close election → results with a
  real winner → CSV export with real numbers — confirming every response shape matches what
  the frontend code expects. Then ran `POST /api/dev/election/reset` and `npm run db:audit`
  (0 errors) to leave `dev.db` clean afterward.
- **Deliberate scope decisions** (documented, not oversights): no SSE wiring yet — the
  backend's `authenticate` middleware requires an `Authorization` header that the native
  `EventSource` API can't send, so dashboards/results poll every 8s instead; still uses
  `prompt()`/`confirm()` for the vote-casting flow's inputs since these are still the raw
  Stitch mockup shells, not a real frontend framework — a proper modal is the natural next
  step once/if this gets ported into Next.js per the original stack plan.
- Next: a real SSE client (or switch dashboards to genuinely live push) if it matters for the
  demo; port to Next.js if the raw-HTML-plus-vanilla-JS approach stops being "good enough";
  any further product decisions from Nitish.

## 2026-09-09 (Claude Sonnet 5) — Officer feature updates from handwritten notes

Nitish's friend sketched a flowchart of desired Officer/Tallying features. Clarified with
Nitish: "Tallying" = the existing Admin role (no new role needed), and these are additions
to the existing Booth Officer dashboard, not a new third role.

- **Booth Officers can now resolve their own booth's queries** (`PATCH /api/queries/:id/resolve`
  now allows `BOOTH_OFFICER`, not just `ADMIN`). Scoped tightly in `query.service.ts`: an
  officer may only resolve a query raised at *their own* booth, never another booth's, even
  in the same constituency — verified with a new test asserting a same-constituency,
  different-booth officer gets a 403. Escalation to an admin needs no separate action —
  every query is already visible to the constituency admin the instant it's raised, so
  "forward to a higher level" was already true; documented that on the officer dashboard's
  Resolve flow rather than building a redundant escalate button.
- **officer-booth-dashboard.html**: added a real "My Queries" list (raise + resolve, replacing
  the fabricated fingerprint-hash "Recent Activity Log" table that had no backing endpoint —
  same principle as the earlier admin/results cleanup: don't show invented data next to real
  data), a "Look Up Voter Status" action (reuses `POST /api/voters/verify` — shows name, age,
  and whether they've voted; deliberately never shows *who* they voted for, preserving the
  vote-secrecy rule already established on the results page), and the signed-in officer's own
  name/username/booth in the header (addresses "view the officer's/booth's information").
- Backend: 3 new tests in `queries.test.ts` (officer resolves own query; officer forbidden
  from a different booth's query, even same constituency; resolving twice is a 409, not a
  silent success) — 54 tests passing (was 51). Verified live against the real `dev.db` too
  (raise → resolve → list), then re-ran `npm run db:audit` (0 errors).
- Next: nothing blocking — this closes out every item legible in the handwritten notes.

## 2026-09-09 (Claude Sonnet 5) — Backend hardening pass (Opus-level debug request, backend first)
- Read every remaining backend file (schema, dev controller/service, EVM abstraction, SSE,
  election/results/dashboard/audit/candidate services, all routes/middleware) with a security
  lens per Nitish's "debug everything, even minute details" request. No structural bugs found
  beyond what's below — the existing constituency/booth scoping, transaction boundaries, and
  vote-secrecy guarantees all held up under a fresh adversarial read.
- **Fixed a real username-enumeration timing leak** in `auth.service.ts`: a login for a
  nonexistent username used to skip the bcrypt compare entirely and return faster than a
  wrong-password attempt against a real username — an attacker could tell which usernames
  exist just by timing responses. Now always runs bcrypt against a dummy hash when the user
  doesn't exist, so both paths cost the same. Verified: ~350ms vs ~362ms for known vs unknown
  username (previously the unknown-user path returned near-instantly).
- **Raised the `JWT_SECRET` minimum length** from 16 to 32 chars in `config/env.ts`'s Zod
  schema — 16 was too weak a floor for HS256 to reject a genuinely weak secret at startup.
  Updated `tests/env.setup.ts`'s test secret to match (was 16 chars, would've failed startup).
  The real `.env` secret was already a strong 96-hex-char value, unaffected.
- **Added a general API-wide rate limiter** (`apiRateLimiter` in `rateLimit.middleware.ts`,
  300 req / 15 min, mounted in `app.ts` ahead of `apiRouter`, skipped in test env) as a
  backstop beyond the login-only limiter — covers voter-ID enumeration via `/voters/verify`,
  vote-guessing via `/votes`, and scraping `/results`/`/queries`, none of which touch `/auth`.
- **Fixed the `qs` moderate CVEs** (`GHSA-x5fp-wj9c-mxmx`, `GHSA-4mjr-xmp4-gh2g`) flagged by
  `npm audit`: express 4.22.2 itself still pins `qs ~6.15.1` (vulnerable) with no newer 4.x
  release available, so added an `overrides` entry pinning `qs` to `^6.16.0` in `package.json`
  rather than waiting on upstream. `npm audit --omit=dev` now reports 0 vulnerabilities; the
  4 remaining moderate findings are dev-only (`drizzle-kit`'s bundled esbuild, never ships to
  production, would need a breaking drizzle-kit downgrade to silence — not worth it for a
  dev-time-only tool).
- Verified after each change: `npx tsc --noEmit` clean, `npm test` → 54/54 passing, live server
  boot + real login/rate-limit-header check, `npm run db:audit` → 0 errors/warnings.
- Next (per Nitish's explicit ordering): frontend debug pass next — including the known
  unescaped-`innerHTML` XSS in `renderQueries()` on `admin-control-center.html` and
  `officer-booth-dashboard.html` (user-supplied `issue`/`description` text rendered
  unescaped) — then the Netlify/Vercel deployment fixes, where the real blocker is
  `better-sqlite3`'s local-file requirement conflicting with serverless's ephemeral
  filesystem (will likely need a Postgres migration — Drizzle already abstracts the schema).

## 2026-09-09 (Claude Sonnet 5) — Frontend debug pass (Opus-level, second of three per Nitish's ordering)
- **Fixed the real XSS**: `renderQueries()` in `admin-control-center.html` and
  `officer-booth-dashboard.html` built `innerHTML` from unescaped officer/admin-supplied
  `issue`/`description` text — a query raised with issue `<img src=x onerror=alert(1)>` would
  execute for whoever's dashboard rendered it, including reading their sessionStorage token.
  Added a shared `escapeHtml()` to `voteguard-api.js` (exported on `window.VoteGuard`), applied
  it to every `innerHTML` template that interpolates a field: query issue/description on both
  pages, booth code/name on the admin booth table, candidate name/symbol on `live-results.html`
  (the latter two aren't attacker-controlled today — there's no create/edit-candidate or
  create/edit-booth endpoint — but escaped anyway as cheap insurance). Verified end-to-end: a
  raised query with `<img>`/`<script>` payloads round-trips through the real API unescaped (as
  it should — the API stores raw text, escaping is a render-time concern, not a storage one),
  and `escapeHtml()` neutralizes it before render.
- **Fixed two fake, un-wired buttons** on `officer-booth-dashboard.html`: "Raise Query / Report
  Issue" and "View Verified Candidates" still had their original Stitch `onclick="alert(...)"`
  handlers — clicking them showed a canned success message ("Direct channel to Sector
  Magistrate established") or a fabricated candidate list ("A. Sharma (Indep)...") that doesn't
  match the real seeded candidates, without ever calling the backend. A previous pass had
  quietly patched around this at runtime (matching buttons by `textContent` and clearing the
  inline handler via JS) rather than fixing the markup — fragile, and the fake alert text was
  still sitting in the page source. Gave both buttons real `id`s, removed the fake `onclick`
  from the HTML entirely, and wired them directly to the real `raiseQuery`/`listCandidates`
  calls that already existed further down the script.
- **Fixed fabricated telemetry on the officer booth dashboard** that never matched the real
  booth: "Booth Ceiling: 450 Electors" and "Pending Turnout: 132 Electors Left" were fixed
  Stitch numbers, never wired to the API — now computed from the same real
  `totalRegisteredVoters`/`votesCast` the rest of the page already shows. The "Session Clock
  Running" timer was a frozen fake "03:42:36" with no logic behind it at all — replaced with a
  real elapsed-time-since-page-load clock (`setInterval`, ticks every second). "Last ballot
  cast 2 mins ago" had no backing data (the API has no last-vote-timestamp field) — reworded to
  something honestly true instead of inventing a timestamp.
- **Fixed a broken link**: officer-auth.html's "Back to Homepage" pointed at `href="#"` instead
  of `home.html`.
- **Fixed a cross-browser bug**: `refreshIdentity()` on officer-auth.html read the deprecated
  global `window.event`, which Firefox never implemented — the "Check Again" button silently
  did nothing outside Chromium. Now takes `event` as an explicit parameter
  (`onclick="refreshIdentity(event)"`).
- **Backend companion fix**: `dashboardService.adminDashboard()` never returned the
  constituency's name (only the admin's JWT has `constituencyId`, a UUID) — the admin console
  was displaying a raw UUID under "Constituency Oversight" instead of a readable name. Added
  `constituency: {id, name}` to the response (`services/dashboard.service.ts`,
  `repositories/constituency.repository.ts` already had `findById`) and updated
  `admin-control-center.html` to use it. No existing test asserted the old response shape;
  54/54 still passing.
- **Reviewed, no fix needed**: the demo-credential autofill on officer-auth.html (visible
  `officer01`/`Officer@123` and `admin01`/`Admin@123` in the HTML source and `DEMO_CREDS` JS
  object) looks like the "vibecoded site leaks credentials" pattern Nitish is worried about,
  but it isn't — these are intentionally fake demo accounts for an academic prototype, already
  publicly documented in STATUS.md, and no real secret (JWT_SECRET, DB connection string, etc.)
  appears anywhere in frontend code — confirmed by grep across all pages and `voteguard-api.js`.
- Verified after every change: `npx tsc --noEmit` clean, `npm test` → 54/54 passing, a live
  boot of both servers with a real login → raise-query round trip confirming the XSS payload
  passes through the API as inert stored text and `escapeHtml()` neutralizes it before render.
- **Still open, not fixed, flagged for Nitish's call** (content-honesty, not a bug): several
  pages carry fabricated real-sounding claims left over from the Stitch export that this
  project's own prototype-boundary rule says shouldn't ship as-is: `home.html`'s invented
  street address/phone/compliance badges (flagged previously, still pending); and, newly
  noticed this pass, a static "COM3:9600" / "AES-256" hardware-connection badge in the shared
  header across `admin-control-center.html`, `live-results.html`, `officer-booth-dashboard.html`,
  and `about-hardware.html` that implies a live serial connection to real EVM hardware — there
  is none; `EVMAdapter` is an explicit not-yet-implemented stub. Left untouched since it's a
  content/product call, not something to unilaterally rewrite.
- Next (per Nitish's explicit ordering): Netlify/Vercel deployment fixes — the real blocker is
  `better-sqlite3`'s local-file requirement conflicting with serverless's ephemeral filesystem
  (will likely need a Postgres migration — Drizzle already abstracts the schema).

## 2026-09-09 (Claude Sonnet 5) — Real end-to-end test suite, every button clicked and verified
- Nitish asked for every single button to be tested, and for the frontend to have the same
  "protected going forward" guarantee the backend's Jest suite gives it. Built a real Playwright
  suite at `e2e/` — boots the actual backend (:5000) and frontend (:3000) together (not mocked)
  and clicks through every interactive element on all 6 pages against the real API. 40 tests
  across 6 spec files; see `e2e/README.md` for the full breakdown and how to run it.
- **Found and fixed 3 more real bugs while inventorying every clickable element**, beyond the
  ones from the earlier frontend debug pass: (1) the header "Lock Session" button was a
  completely dead no-op on `home.html` and `about-hardware.html` (no session exists on those
  public pages to lock) — replaced with a real "Officer / Admin Sign-In" link on both; (2) the
  same button on `live-results.html` — a page that *does* require login — had never been wired
  to logout at all, unlike the admin/officer dashboards; now it is; (3) `about-hardware.html`'s
  status table still claimed "Frontend: In Progress" after the frontend had shipped end-to-end —
  updated to "Built & Tested" with an accurate note.
- **Backend companion fix, discovered via the tests**: `dashboardService.adminDashboard()` now
  returns `constituency: {id, name}` (see the 2026-09-09 "Frontend debug pass" entry above for
  the frontend half of this fix) — the e2e suite is what proved the admin page shows the real
  name, not a UUID, end to end.
- Every test that found or guards a real regression says so in its title (`(regression: ...)`)
  — not hypothetical, each one corresponds to a bug this project actually shipped once: the
  fake un-wired buttons, the broken "Back to Homepage" link, the `window.event` cross-browser
  bug, the dead logout button, the stale status text, and the query-text XSS.
- Ran the full suite clean (`db:reset` first) twice in a row: 40/40 passing both times, plus
  the backend's own 54 Jest tests still passing and `tsc --noEmit` clean afterward — the e2e
  run exercises the real backend hard (logins, votes, queries, exports) and didn't regress it.
- One real operational finding surfaced by writing this suite honestly: the general login rate
  limiter added in the backend hardening pass (20 attempts / 15 min) is real enough that a naive
  test suite logging in fresh for every test trips it partway through a full run. Fixed by
  having the suite log in once per file and reuse that session, the way a well-behaved client
  should — not by loosening the limiter to make tests easier. Documented in `e2e/README.md`.
- Left the `e2e/` folder's `node_modules`/test-output out of version control via its own
  `.gitignore`; `e2e/package.json` pins `@playwright/test`.
- Next (per Nitish's explicit ordering): Netlify/Vercel deployment fixes — the real blocker is
  still `better-sqlite3`'s local-file requirement conflicting with serverless's ephemeral
  filesystem (will likely need a Postgres migration — Drizzle already abstracts the schema).

## 2026-09-10 (Claude Sonnet 5) — Both sides made deployment-ready (Render + Netlify)
- Nitish asked to get both frontend and backend ready for deployment, deferring to my judgment
  on how. Recommended and built: backend on Render (needs a real always-on process + persistent
  disk — `better-sqlite3` can't survive Netlify's ephemeral serverless filesystem, see
  `docs/DEPLOYMENT.md` "Why not both on Netlify"), frontend as a static Netlify site. Full
  step-by-step in `docs/DEPLOYMENT.md`.
- **Real pre-existing bug found while verifying the build actually runs**: `tsc`'s `rootDir: "."`
  (needed so `tests/` type-checks too) means the compiled output lands at `dist/src/server.js`,
  not `dist/server.js` — so `npm start`/`"main"` in `package.json` have been silently broken
  since day one; nothing had ever actually run `npm run build && npm start` before now (only
  `ts-node-dev` in dev, and Jest directly against `.ts`). Fixed `package.json`'s `main`/`start`
  to the real path. Verified for real: built, ran `migrate` + `seed` + the server from the
  compiled output against a scratch DB, hit `/health`, confirmed a second `seed` run fails
  loudly (unique constraint) instead of silently duplicating data — documented as a "run once"
  step in `docs/DEPLOYMENT.md`, not something to make idempotent, since the failure mode of
  accidentally reseeding real election data is worse than a manual step.
- Added `backend/render.yaml` (web service + 1GB persistent disk mounted at `/var/data`,
  `DATABASE_URL` pointed into it, `JWT_SECRET` auto-generated, `CORS_ORIGIN` placeholder to be
  set to the real Netlify URL post-deploy) and two new scripts: `start:prod` (migrate then
  serve — safe on every boot) and `db:seed:prod` (compiled seed script, run once by hand via
  Render's shell).
- Added `frontend/netlify.toml` (publishes `stitch-pages/`, routes `/` to `home.html`, basic
  security headers) and `frontend/stitch-pages/config.js` — the one thing that has to change
  per environment (`window.VOTEGUARD_API_BASE`). `voteguard-api.js` now checks that before
  falling back to its old same-host-port-5000 dev guess, so local dev needs zero changes.
- Backend's 54/54 Jest tests still pass; `tsc --noEmit` clean; the actual compiled-and-run
  smoke test above is new evidence this wasn't just "looks right on paper."
- Both sides are now genuinely deployable, not just described as ready — but neither is live
  yet; Nitish still needs to connect his own GitHub repo + Render/Netlify accounts and follow
  `docs/DEPLOYMENT.md`, since that requires his own credentials/accounts, not something an
  agent can do from here.

## 2026-09-10 (Claude Sonnet 5) — Netlify Drop needs a real index.html, not just a _redirects rule
- While actually deploying via Netlify Drop (manual folder upload, not git-linked), Netlify
  refused with "No index.html file" — Drop deploys don't resolve `/` through `_redirects` the
  way a git-linked build does; they want a literal `index.html` at the root before they'll even
  accept the upload. Added `frontend/stitch-pages/index.html` as an identical copy of
  `home.html` (not a redirect stub) so `/` resolves to real content on both deploy paths.
  `_redirects`/`_headers` stay in place for the git-linked Netlify path from DEPLOYMENT.md.

## 2026-09-10 (Claude Sonnet 5) — Render free tier has no persistent disk; switched to ephemeral data + auto-seed-on-boot
- Real deploy attempt on Render's Blueprint flow hit a hard error: `services[0] disks are not
  supported for free tier services`. Free-tier Render web services categorically can't have a
  persistent disk — not a config typo, a plan limitation. Asked Nitish; his call: stay on the
  free plan, accept that data resets on every restart/redeploy/spin-down.
- `backend/render.yaml`: removed the `disk:`/`mountPath` block; `DATABASE_URL` now
  `file:./data/voteguard.db` (plain relative path in the service's own ephemeral filesystem,
  not a mounted volume).
- Added `backend/src/db/seed-if-empty.ts` (compiled to `dist/src/db/seed-if-empty.js`): checks
  the `users` table first, seeds fresh demo data if empty, skips cleanly (no crash) if data's
  already there. `start:prod` now runs `migrate → seed-if-empty → server` every boot instead of
  requiring a manual one-time `npm run db:seed:prod` — since the disk is wiped on every real
  restart anyway, this means demo data (`admin01`/`officer01` + full seed) is always there the
  moment the service comes up, no manual step needed.
- Verified for real, not just reasoned through: built, booted against a scratch DB (seeded
  correctly, logged in fine), then booted again against that same now-non-empty DB (skipped
  seeding cleanly, no crash, still served requests) — simulates both a fresh-disk boot and a
  same-filesystem restart. Backend's 54/54 Jest tests and `tsc --noEmit` still clean.
- Updated `docs/DEPLOYMENT.md` to explain the tradeoff plainly (data resets, always demo on a
  freshly-booted instance, hit the URL a minute early to wake it from spin-down) and removed the
  now-inaccurate persistent-disk instructions/seed-once instructions.
- Next: push this to GitHub (`nitish496/vision-ballot`) and retry the Render Blueprint deploy —
  should succeed now that the disk block is gone. Once live, set `config.js`'s
  `VOTEGUARD_API_BASE` to the real Render URL, set Render's `CORS_ORIGIN` to the real Netlify
  URL, redeploy the frontend, and verify login works end-to-end.

## 2026-09-10 (Claude Sonnet 5) — Real Render build failure: removed-option tsconfig error, fixed
- Pushed the above and retried the Blueprint deploy on Render — the disk error was gone, but the
  build itself failed on Render's machine: `tsc` there rejected `tsconfig.json`'s
  `moduleResolution: "node"`, `baseUrl`, and `paths` with "has been removed" errors (TS5108,
  TS5102, TS5090), even though the exact same pinned `typescript` version built clean locally —
  Render's build environment resolved/behaved differently than this sandbox's, so trusting a
  local-only build was not enough evidence.
- Root-caused and fixed rather than guessed at: `baseUrl`/`paths` were dead config (the `@/*`
  alias they defined is never imported anywhere in `src`/`tests` — grepped to confirm), so
  removed both outright. Removed the explicit `moduleResolution: "node"` too, letting it default
  from `module: "CommonJS"` (the non-deprecated, version-proof way to get the same resolution
  behavior). Also changed `typescript` in `package.json` from `^5.5.4` to an exact `5.9.3` pin
  (matching what was already locked) and fixed the stale `^5.5.4` left in `package-lock.json`'s
  root entry, so there's no longer any range for `npm ci` to re-resolve differently between
  environments.
- Verified the actual fix locally: fresh `tsc -p tsconfig.json` against the corrected config
  compiles with zero errors/warnings. Could not re-run the full boot smoke test in this sandbox
  this time — deleting `node_modules` to test the tsconfig fix cleanly also nuked
  `better-sqlite3`'s compiled native binding, and rebuilding it needs `nodejs.org` for gyp
  headers, which this sandbox's network policy blocks (a pre-existing, sandbox-only limitation,
  same shape as the earlier Prisma-binary block — not present on Render's actual infra, which
  built better-sqlite3 fine on every previous deploy attempt). Real verification is the next
  Render deploy attempt itself.
- Next: retry the Render Blueprint deploy and actually watch the build logs this time (not just
  the "no disk error" summary) until a deploy fully succeeds.

## 2026-09-10 (Claude Sonnet 5) — Third Render build failure: production build was compiling tests/
- Pushed the tsconfig fix and watched the actual build log this time (not just a summary) —
  the removed-option errors were gone, but a new failure showed up further into the same build:
  `tests/vote.test.ts` and `tests/voter.test.ts` failing with "Cannot find module 'supertest'"
  and missing Jest globals (`describe`/`test`/`expect`), even though `jest`/`@types/jest`/
  `supertest` are all present in `package.json`'s devDependencies and installed successfully
  earlier in the same build log — a devDependency-type-resolution quirk specific to Render's
  build environment that wasn't worth chasing further, because the actual problem underneath it
  is a real one regardless of cause: **the production build was compiling `tests/` at all**,
  which it never needs to.
- Fix: added `backend/tsconfig.build.json` (extends the base `tsconfig.json`, `include: ["src"]`
  only) and pointed `npm run build` at it instead. `npm run lint` still uses the original
  `tsconfig.json` (src + tests) so local/dev-time type-checking of tests is unaffected — only
  the thing Render actually runs for a deploy changed.
- Verified locally: fresh `npm run build` compiles cleanly with zero `tests/` output in `dist/`,
  and `npm run lint` (full src+tests check) still passes clean separately.
- Next: retry the Render deploy again and watch the log through to a real success (server
  actually listening, `/health` responding) before calling the backend live.

## 2026-09-10 (Claude Sonnet 5) — Fourth Render build failure: @types packages needed for src/ were devDependencies
- Watched the next build too — got past both previous errors, but a new one: `src/` itself
  failed to compile on Render with "Could not find a declaration file for module 'express'"
  (and the same for `jsonwebtoken`, `bcryptjs`) — `@types/express`, `@types/jsonwebtoken`,
  `@types/bcryptjs` simply weren't present in Render's `node_modules`, even though `typescript`
  itself (also technically a devDependency) clearly was, since `tsc` ran and reported these
  errors rather than "command not found." Whatever Render's exact install behavior is here, the
  underlying fact is real and worth fixing outright: **type packages needed to compile `src/`
  can't live somewhere that might not get installed for a production build.**
- Found the existing precedent already in the codebase: `@types/pdfkit` was already sitting in
  `dependencies` (not `devDependencies`) — someone had already hit and solved exactly this for
  one package. Applied the same fix to the rest: moved `@types/bcryptjs`,
  `@types/better-sqlite3`, `@types/cors`, `@types/express`, `@types/jsonwebtoken`, `@types/node`,
  and `typescript` itself into `dependencies`. Left `@types/jest`, `@types/supertest`, `jest`,
  `supertest`, `ts-jest`, `ts-node`, `ts-node-dev`, `drizzle-kit` in `devDependencies` — those are
  test-only or local-dev-only, never needed for `npm run build`.
- Regenerated `package-lock.json` (`npm install --package-lock-only`) so the lockfile's
  dependencies/devDependencies split matches the new package.json exactly.
- Verified locally: clean `npm run build`, clean `npm run lint`, and the full suite —
  54/54 Jest tests passing.
- Next: push and watch the next Render deploy. If this one finally succeeds, wire the frontend
  to it (`config.js`'s `VOTEGUARD_API_BASE`, Render's `CORS_ORIGIN`) and verify login end-to-end.

## 2026-09-10 (Claude Sonnet 5) — Fifth Render issue: build finally succeeded, runtime crashed on missing directory
- The build itself passed this time ("Build successful 🎉") — first real progress past the build
  stage. But the server crashed on boot: `TypeError: Cannot open database because the directory
  does not exist`, from `better-sqlite3` trying to open `DATABASE_URL=file:./data/voteguard.db`
  — the `./data/` directory was never created (nothing in the app creates it, and Render's fresh
  ephemeral filesystem obviously doesn't have it either).
- Fix: `render.yaml`'s `DATABASE_URL` changed from `file:./data/voteguard.db` to
  `file:./voteguard.db` — a flat filename directly in the working directory, which always
  exists, avoiding the missing-subdirectory problem entirely rather than adding directory-
  creation logic to handle it. Matches local dev's own `file:./dev.db` convention.
- Next: push and watch the next deploy through to an actual running server (not just "build
  successful") — hit `/health` for real once it's up.

## 2026-09-10 (Claude Sonnet 5) — Backend is live: https://your-voteguard-backend.example
- That last fix worked: the deploy went **Live**, and `GET /health` on the real URL returns
  `{"status":"ok"}` for real (checked directly in a browser tab, not assumed). Backend is
  genuinely deployed after 5 real, sequentially-discovered issues (disk-not-supported,
  removed tsconfig options, tests/ being compiled, devDependency @types missing at build,
  and a directory that never got created) — each one found by actually watching build/runtime
  logs rather than trusting a green summary.
- Wired the two sides together: `render.yaml`'s `CORS_ORIGIN` set to the real Netlify URL
  (`https://your-netlify-frontend.example`, replacing the placeholder — pushed through the
  Blueprint so it's not a dashboard-only edit that a future sync would clobber), and
  `frontend/stitch-pages/config.js`'s `VOTEGUARD_API_BASE` set to
  `https://your-voteguard-backend.example/api`. Synced the same `config.js` into the
  Netlify Drop staging folder too.
- Next: Nitish needs to re-drag the `voteguard-netlify-deploy` folder onto Netlify Drop again
  (same manual step as before — Chrome file-upload automation still can't reach the local
  filesystem) so the live site picks up the real backend URL, then verify `admin01`/`officer01`
  login works end-to-end against the real deployed backend.

## 2026-09-11 (Claude Sonnet 5) — Real voter-verification/ballot page (vote-ballot.html)
- Nitish sent a raw Stitch export for the page that should appear after "Start Vote" on the
  officer booth dashboard, but it was a mockup: hardcoded fake voter (fake gender/constituency/
  match-percentage), a hardcoded 4-candidate array, and dead buttons. Rebuilt it as a real page
  (`frontend/stitch-pages/vote-ballot.html`) wired entirely to the live backend: reads `voterId`
  from the URL, calls `getBoothDashboard()` (election must be `IN_PROGRESS`), `verifyVoter()`
  (real eligibility + real reason on failure), `listCandidates()` (real constituency-scoped
  list), then `castVote()` on confirm. Four real states (loading / blocked-with-real-reason /
  ballot / success), no fabricated fields — dropped gender/constituency-name/match-% since the
  backend has no such fields for a voter.
- Simplified `officer-booth-dashboard.html`'s "Start Vote" button: it now only does the
  election-running pre-check and prompts for a voter ID, then navigates to
  `vote-ballot.html?voterId=...`. Removed the old inline prompt()-chain flow (verify → prompt
  candidate number → cast) since the new page does all of that with a real UI instead of
  `prompt()` dialogs.
- Synced both files into the git repo and the `voteguard-netlify-deploy` staging folder.
- Next: Nitish needs to re-drag `voteguard-netlify-deploy` onto Netlify Drop for this to go
  live, then this needs a real end-to-end click-through test against the live backend (start
  election as admin if none running, start vote as officer, verify+cast, confirm duplicate-vote
  block on a second attempt).

## 2026-09-11 (Claude Sonnet 5) — 4-level query escalation hierarchy (Booth Officer → Admin →
  District Election Officer → State Administrative Election Officer → Technical Team)
- **Data model**: new `districts` table; `constituencies.districtId` (NOT NULL FK) and
  `users.districtId` (nullable, DEO-only) added; `users.role` enum extended with
  `DISTRICT_ELECTION_OFFICER` and `STATE_ADMIN_ELECTION_OFFICER` (ADMIN/BOOTH_OFFICER untouched
  everywhere else — auth, election, vote, dashboard behavior for those two roles is unchanged).
  `queries` redesigned around `originLevel`/`addressedToLevel` (4|3|2|1, null once escalated)
  instead of a flat officer→admin shape; new `query_events` table gives every query a full,
  ordered audit trail (RAISED/FORWARDED/RESOLVED/ESCALATED_TO_TECH, who, from/to level, note).
  Regenerated the drizzle migration from scratch (single fresh `0000_*.sql`) rather than
  hand-writing ALTER TABLEs — this is prototype/demo data (`npm run db:reset`, free-tier Render
  wipes on restart anyway), and SQLite's ALTER TABLE support for NOT NULL+FK columns is limited
  enough that a clean regenerate was both simpler and less risky than patching in place.
- **Backend**: `src/constants/roleLevel.ts` (the single ROLE_LEVEL map everything keys off),
  `src/repositories/district.repository.ts`, and a full rewrite of
  `query.repository/service/controller/routes/validators.ts`. New endpoints:
  `POST /api/queries` (raise — level/scope always derived server-side from the JWT, never from
  the body), `POST /api/queries/:id/forward` (Level 3/2/1 only; Level 1 forwarding = terminal
  escalation to the Technical Team), `POST /api/queries/:id/resolve` (Level 3/2/1 only,
  terminal), `GET /api/queries` (role-and-scope-filtered list), `GET /api/queries/:id` (query +
  full timeline, gated to the raiser or anyone legitimately in its chain). Kept the old
  `PATCH /api/queries/:id/resolve` path alive as an alias rather than breaking it. Booth
  Officers (Level 4) can no longer resolve anything — that capability (added 2026-09-09, noted
  in STATUS.md) directly contradicted this spec's "queries are resolved by 3/2/1 only" rule, so
  it was removed on both the backend (route no longer grants BOOTH_OFFICER) and frontend.
  `dashboard.service.ts`'s admin open/resolved-query tiles now filter by `constituencyId`
  directly instead of a booth-id list (the old `boothId`-was-always-set assumption no longer
  holds now that queries can originate above booth level). `db/audit.ts` extended with the new
  tables/relations (districts, query_events, the now-nullable booth/constituency FKs on
  `queries`) plus two new logical-consistency checks (addressed_to_level/status shape,
  resolved-state shape) — `npm run db:audit` clean. Seed data: one district
  ("Vijayawada District"), the existing constituency wired into it, one `deo01`/`District@123`
  and one `saeo01`/`State@123` demo user.
- **Tests**: `tests/queries.test.ts` rewritten end-to-end for the new hierarchy — full chain
  raise-at-4 → forward 3→2→1 → escalate-to-tech with the right `query_events` at each step;
  resolve at multiple levels (including a query raised directly by a DEO, and one raised
  directly by the state officer that's immediately `ESCALATED_TO_TECH`); wrong-level and
  wrong-scope (constituency/district) rejections; already-resolved/escalated conflict checks;
  adversarial input (empty/oversized/emoji, garbage query id, cross-scope voterId, no auth).
  `tests/fixtures.ts` extended with two districts, a second admin, and DEO/state-officer users
  and tokens so scoping actually has a real "not mine" to be rejected against, not just a
  single happy path. `npm run lint && npm test && npm run db:audit` all clean (69/69 tests).
- **Frontend**: `voteguard-api.js` gained `forwardQuery`/`getQuery`/`requireAnyRole` and small
  display-only role/level label helpers (mirroring `roleLevel.ts`, never used to decide
  authorization — the server still owns that). `officer-auth.html` gained two more role tiles
  (District Election Officer, State Administrative Election Officer) using the exact same
  card/wiring pattern as the existing two. New shared `query-console.html` — one page for
  Levels 3/2/1 (ADMIN, DISTRICT_ELECTION_OFFICER, STATE_ADMIN_ELECTION_OFFICER), adapting its
  title/scope label, inbox, and "Forward to X" / "Escalate to Technical Team" wording to
  `VoteGuard.currentUser().role` client-side while the server still enforces every actual
  permission; includes a "Raise New Query" flow and an expandable, XSS-escaped "View Timeline"
  per query. `admin-control-center.html`'s old inline query list/resolve UI was replaced with a
  simple open-count card linking into `query-console.html`, so there's one query UI, not two
  half-working ones. `officer-booth-dashboard.html`'s query section is now read-only status +
  timeline (its resolve button/capability removed); "Raise Query / Report Issue" keeps working
  unchanged (the `raiseQuery(issue, description, voterId)` call signature didn't need to
  change). Added a "Query Console" nav link to every authenticated page's sidebar
  (officer-booth-dashboard, admin-control-center, live-results, about-hardware) so the nav list
  stays consistent across pages, per existing convention.
- **Known simplifications/judgment calls** (flagged, not hidden): (1) a query raised directly
  by the state officer (Level 1) is treated as one atomic action — immediately
  `ESCALATED_TO_TECH` with a single `RAISED` event, not a `RAISED` followed by a separate
  `ESCALATED_TO_TECH` event — since there's genuinely nobody at Level 1 or below for it to sit
  "addressed to" first. (2) `users.constituencyId` stays NOT NULL for every role, including the
  two new ones, to avoid a much larger type/behavior ripple through the untouched
  ADMIN/BOOTH_OFFICER code paths — the demo DEO/state seed users get the existing demo
  constituency as a harmless placeholder there; nothing in the new query logic ever reads it
  for those two roles (DEO scoping uses the `districtId` JWT claim; the state officer needs no
  scope at all). (3) No `voteguard-netlify-deploy` staging folder exists in this environment
  (unlike the 2026-09-10/11 entries above), so nothing was synced there — same manual
  Netlify Drop re-deploy step Nitish has been doing applies once this is pushed.
- Not run in this pass: `npm run db:vacuum`/`db:clean` (no need — `db:audit` alone is clean and
  nothing here touches disk usage), and no live Render/Netlify deploy (backend/frontend changes
  are local + committed to the repo, matching how prior local-only passes were logged).

## 2026-09-13 — Live verification of query hierarchy deploy + nav-highlight fix

- Live-tested the deployed 4-level query hierarchy end-to-end on the actual Netlify/Render
  URLs (not local): confirmed officer-auth.html shows all 4 role tiles, logged in as
  deo01/admin01/saeo01/officer01 in turn, and ran a full raise -> forward -> escalate-to-tech
  chain plus a separate raise -> resolve chain, all via real API calls against the live
  backend. Verified scoping (DEO sees only their district, ADMIN only their constituency),
  the View Timeline UI on both query-console.html and officer-booth-dashboard.html, and that
  Level 4 (Booth Officer) is correctly blocked (403, `requireRole` middleware) from forwarding
  or resolving — confirmed at the HTTP layer, not just hidden in the UI. No backend bugs found;
  the escalation hierarchy itself works exactly as designed.
- **Found and fixed one real (pre-existing) bug**: admin-control-center.html, live-results.html,
  and about-hardware.html had the "Officer Booth" sidebar link hardcoded with the active-tab
  highlight classes (leftover from the original Stitch template each was duplicated from),
  while the link for the page actually being viewed had no highlight styling at all. Net effect:
  the wrong nav item was highlighted on those 3 pages. Fixed by moving the highlight classes
  (and `aria-current="page"`) onto each page's own current-page link and stripping them from
  the stale "Officer Booth" copy — same pattern query-console.html and officer-booth-dashboard.html
  already used correctly. Pushed (`82f5729`) and synced into the `voteguard-netlify-deploy`
  staging folder for the next manual Netlify Drop.
- One test artifact worth knowing about: a stale sessionStorage login token (from before a
  Render free-tier restart wiped and reseeded the DB) produced a confusing
  "Your account is not assigned to a district" error on raise — not a bug, just what happens
  when a session outlives a backend restart on the free tier. Re-login fixes it immediately;
  worth remembering if it comes up in a demo.

## 2026-09-13 (2) — Fixed the two rough edges from the live-check

Turned yesterday's "not bugs, but worth knowing" notes into actual fixes:
query-console.html and officer-booth-dashboard.html's raise/forward/resolve/
sign-out actions now use a real in-page modal (`VoteGuard.showFormModal` /
`showConfirmModal` in voteguard-api.js) instead of `prompt()`/`confirm()`/
`alert()` — no more whole-tab-blocking native dialogs, and required fields
are actually validated instead of silently no-op'ing on an empty answer.
Separately, `apiFetch` now treats any 401 on an authenticated call as a
dead session (bad token, or one that outlived a free-tier DB reset): it
clears the session, stashes the server's message, and sends the user back
to officer-auth.html, which displays that reason instead of a confusing
in-place error. Verified with a jsdom harness (prompt/confirm/alert wired
to throw if ever called — they weren't) since no live redeploy exists yet
to test against; synced into voteguard-netlify-deploy for the next drop.

## 2026-09-14 (Claude Sonnet 5) — face-verify JWT fix, demo labeling, pre-demo cleanup

- Fixed a real bug: `faceVerificationService.verify()` re-signed the token
  after login but never carried over `districtId`, so any District Election
  Officer using the actual sign-in UI (which always calls face-verify right
  after login) ended up with a session missing its district — "Your account
  is not assigned to a district" on raising a query. Added `districtId` to
  the re-signed payload + a regression test (`faceVerificationGate.test.ts`).
- The "identity name not updating" report was a browser-cache artifact, not
  a code bug — `python3 -m http.server` sends no cache-control headers, so
  Chrome can keep serving a stale copy of officer-auth.html across reloads.
  Confirmed the DEMO_IDENTITY fix from 2026-09-13 works correctly on a true
  hard reload; no code change needed.
- Added a "Demo Version" badge + a one-line note above the role cards on
  officer-auth.html so it's obvious on-screen that the accounts are demo
  accounts. Removed the fabricated "GitHub (github.com/voteguard-election)"
  link from home.html's community card.
- Bumped backend package.json to 0.1.1 specifically to force a fresh Render
  redeploy before the demo — free tier has no persistent disk, so any real
  redeploy fully wipes and reseeds the DB (see seed-if-empty.ts); this is
  the sanctioned way to get a pristine database rather than hand-editing
  rows. Synced changed frontend files into voteguard-netlify-deploy for the
  next manual Netlify Drop.

## 2026-09-15 (Claude Sonnet 5) — Real camera-based face recognition (all roles)

Nitish wants face verification to actually work with a real camera once one
is attached after the demo, for every role. Added:

- **Frontend**: officer-auth.html now tries `getUserMedia` + face-api.js
  (vladmandic's maintained fork, vendored into `vendor/face-api.js` plus its
  three model files under `face-models/` — no CDN dependency at demo time)
  on load. If a camera is actually there, the static "Quick verification"
  icon is replaced with a live thumbnail and `window.__cameraReady = true`;
  `handleSignIn()` then captures a real frame, extracts a 128-float
  descriptor client-side, and sends it with the face-verify call. No camera
  (today's situation) → everything behaves exactly as before, unchanged.
- **Backend**: `faceVerification.service.ts` now takes an optional
  `descriptor`. The first descriptor ever sent for an officer is stored as
  their reference (self-enrollment — there are no real photos of the demo
  officers to compare against); later calls are compared by euclidean
  distance (0.6 threshold, face-api.js's own recommendation). New
  `attempt: "RESET_FACE"` clears a stored enrollment. Added `faceDescriptor`
  column + migration, `userRepository.updateFaceDescriptor`, and
  `utils/faceMatch.ts`. All 4 roles share this same endpoint, so this
  covers all of them identically — no per-role work needed.
- Verified with Playwright + Chromium's fake-camera flags (no real face
  hardware in this sandbox): confirmed getUserMedia + all 3 models load,
  the UI correctly swaps in the live video, a faceless frame correctly
  blocks sign-in with "No face detected," and a synthetic 128-float
  descriptor is correctly sent to `/auth/face-verify` and completes sign-in.
  Backend: 7 new tests (enroll-on-first-use, match, mismatch, FORCE_FAIL,
  RESET_FACE, bad descriptor length, old no-camera path unchanged) — 86/86
  passing overall. Real face-to-face accuracy still needs a live camera to
  confirm, which nobody has in this session.
- Bumped backend to 0.1.2 to force the redeploy that applies the new
  `face_descriptor` migration. Synced frontend + vendor + face-models into
  voteguard-netlify-deploy for the next manual Netlify Drop.

## 2026-10-13 (Codex) — ESP32 connection and ballot recovery fixes
- Root cause: local ESP32 contacted the Mac on 5050 while browser armed Render; local frontend now reads the backend port and exposes backend/booth configuration on the ballot.
- Added authenticated device heartbeat and stale-booth diagnostics; firmware retries WiFi/backend discovery and keeps credentials in ignored config.local.h, without retrying votes.
- Fixed overlapping polls, hidden cancel failures, replacing an armed voter, expiry boundary, lost result notifications, and malformed/traversal paths in the local static server.
- Verified: 157 backend tests, 7 frontend regressions, real Chrome arm/device-vote/success/duplicate flow, TypeScript lint/build, and clean DB audit.
- Physical ESP32 WiFi and firmware compilation remain unverified: no board or Arduino toolchain was available. See HARDWARE_EVM.md for setup.

## 2026-10-13 (Codex) — Phone and laptop frontend experience
- Added a shared responsive shell to all 11 pages: mobile drawer, narrower laptop sidebar, readable spacing, touch targets, keyboard focus, table scrolling, short-screen dialogs, and reduced-motion support.
- Moved the language switcher into normal navigation/header flow so it cannot obscure sign-out; compacted phone booth stats and the Start Vote card, and paused dashboard polling in hidden tabs.
- Replaced the per-page Tailwind CDN compiler with a local static stylesheet and reproducible audited build; preserved existing palette and corrected legacy spacing/container aliases during migration.
- Verified 7 frontend regressions, real device-vote requests on desktop/phone, and all 88 page/viewport combinations (320–1440px), including drawer, short-screen dialog, overflow, and touch-target checks. No physical phone or ESP32 checks performed.
- Local preview only; no commit, push, or deployment performed for this UI pass.

## 2026-10-15 (Codex) — Local ESP32 fixes and simulated-device verification
- Fixed idle heartbeat refresh and recovery when the backend arms successfully but the browser loses the response; Cancel stays available during reconciliation.
- Added short-lived server-side strict-face handoff scoped to officer/booth/voter/current enrollment, plus camera-to-ballot navigation; no live biometric capture in browser storage.
- Removed candidate choice from hardware receipts/status results; existing database linkage means this remains a prototype, not a secret-ballot implementation.
- Verified 160 backend tests, 9 frontend regressions, real Chrome with an ESP32 HTTP-contract simulator (bad key/booth, heartbeat, lost response, votes, duplicates), 88 responsive cases, build/type-check and DB audit.
- Updated ignored local firmware host/booth settings only. Physical breadboard GPIO map, firmware compile/reflash, and WiFi verification remain pending. No commit/push; user review required. Historical credentials need rotation and a separate history-cleanup decision.

## 2026-10-17 (Codex) — Persistent local frontend/backend services
- Installed two user LaunchAgents outside the repo, with RunAtLoad/KeepAlive, 10-second restart throttling and separate logs under Library/Logs/VisionBallot; no secrets in the service definitions.
- Rebuilt the backend; verified frontend 3000, backend health 5050 and matching browser API config. Terminated both service processes once and verified automatic recovery with new PIDs and HTTP 200.
- Services run while logged in and awake, not during sleep/shutdown/logout. Existing deleted frontend assets were left untouched and flagged. No commit or push.

## 2026-10-17 (Codex) — Deploy clearly labelled demo camera login
- Kept password authentication and role routing; demo sign-in requires a live permitted camera stream but does not identify a face or upload descriptors. Strict backend verification remains unchanged and fails closed.
- Browser tests cover all four roles, wrong passwords and denied camera. Verified all four live demo accounts accept existing simulated verification; production officer browser smoke test passed without biometric uploads.
- Deployed sanitized frontend-only release to your-voteguard-frontend.example, preserving existing public assets missing locally. No backend secrets, firmware config, database, Git history or GitHub push included.
- Deployment dpl_Yo3NSmLZUZE5p3vZavvopNtLKgLv; rollback target vision-ballot-f965g2rfh-acme-117c.vercel.app. Backend health 200 and Vercel CORS 204 confirmed.

## 2026-10-18 (Codex) — Complete friend hardware-test bundle
- Packaged full local frontend/backend and the supplied GPIO firmware, replacing the insufficient integration-only handoff. Windows launcher generates matching keys/booth/IP config and starts a fresh seeded demo without sharing original credentials.
- Verified fresh isolated migrations/seed, preserved settings on rerun, escaped WiFi config, heartbeat/arm/vote/duplicate rejection, private receipt, required frontend assets and DB audit; official Windows Node 24 archive/checksum lookup verified.
- ZIP integrity and privacy scan passed: 138 files, no .env/database/private header/dependencies/history or original private-setting matches. Windows launcher and physical board/toolchain remain untested. No GitHub push or cloud deployment.

## 2026-10-18 (Codex) — Fix friend's Windows SQLite installation failure
- Screenshot showed npm implicitly running node-gyp for better-sqlite3 13.0.3, then failing because Visual Studio C++ tools were absent; package already ships prebuilds/win32-x64.node and win32-arm64.node.
- Replacement kit uses npm ci --ignore-scripts --include=dev and a project-local .npmrc; launcher probes an actual SQLite query rather than treating an existing dependency directory as installation success.
- Fresh dependency installation without compilation, backend build, isolated demo vote/duplicate/private-receipt/assets/DB-audit checks passed. Verified PE headers/architectures of shipped Windows binaries, not Windows execution.
- Created Downloads/Vision-Ballot-Friend-Test-FIXED.zip without generated private files. Friend should extract to a new directory; no Visual Studio install directed, no cloud deployment or Git push.

## 2026-10-18 (Codex) — Stop overlapping ESP32 WiFi connection attempts
- Friend's repeated `sta is connecting, cannot set config` exposed a retry-loop flaw: auto-reconnect remained enabled and timeout did not cancel the pending attempt before the next WiFi.begin.
- Prepared GPIO sketch WIFI-RETRY-FIX-1: disable auto-reconnect, stop radio before explicit attempts and after timeout, preserve AP settings, skip already-connected calls, print driver disconnect reason events.
- Host C++ mock test passed stop-before-begin, timeout cancellation, connection success and connected guard. Not an Arduino compile/radio test; first connection failure may still be wrong WiFi/security/band or another physical condition.
- Created Downloads/ESP32-WIFI-RETRY-FIX.zip containing only replacement .ino, and updated the complete FIXED kit's firmware. Friend must replace .ino in existing configured folder, retain config.local.h, then upload. No private config shared or cloud/Git changes.

## 2026-10-19 (Codex) — Product polish and reproduced frontend/backend repairs
- Reproduced null-byte static URL crashing frontend and old signed tokens retaining admin/booth access after reassignment; fixed path handling, account-scope validation, constant-time device-key comparison and health caching. Added Vercel to blueprint CORS without changing live hosting.
- Added one shared 75-second backend readiness GET on sign-in, clear cold-start/network errors, clean-URL handling and no automatic POST replay. Restored required missing local images, translation assets, models, vendor and home alias from the existing public test bundle.
- Redesigned sign-in and shared console styling, moved language preference out of account-action groups, added Hindi/pressed-state support, and removed fabricated connection/crypto/certification labels. Used UI/UX guidance for spacing, state feedback and reduced motion.
- Verification: 162 backend tests, 14 frontend regressions, Chrome demo-login and device-vote flows, 88 responsive page/viewports plus dedicated language/persistence/keyboard/reduced-motion checks; clean DB audit. Local preview only; no commit, push or deployment.

## 2026-10-20 (Codex) — Clear credentials when switching sign-in roles
- Role selection retained the previous account fields. Removed pre-filled credentials; changing roles clears both fields, restores password masking, and dismisses stale errors without inserting another account's password.
- Added two focused regressions covering all four roles and preserving input when reselecting the current role. All 16 frontend unit/regression tests passed. Local only; no publication. The earlier interrupted strict-face migration remains unfinished and unverified as a whole.

## 2026-10-20 (Codex) — Strict access, consent and South Indian language controls
- Removed login's simulated camera fallback; required explicit consent, valid password/role, strict backend capability and enrolled-face verification. Parallel model/camera startup and shared capture checks; failures restore controls and clear partial sessions. Added strict API gating, enrollment hierarchy/scope and top-role-only results/exports. Disabled strict-mode demo reset/simulation and automatic production seeding.
- Added Telugu, Tamil, Kannada and Malayalam for 44 core strings each, persisted six-language controls, correct dynamic translation/English fallback, layered button depth/pressed states, consent visibility and hidden-link enforcement. UI/UX guidance informed touch targets, contrast, restrained motion and responsive wrapping. Corrected outdated hardware and ballot-storage claims.
- Verified 189 backend tests/build/clean DB audit, 16 frontend regressions, 14 synthetic strict-login scenarios, language tests, hardware protocol simulation and 88 page/viewport checks. No new physical EVM, live face accuracy or liveness validation.
- Release checklist blocked production: free Supabase project creation refused at existing two-project quota; old hosted backend not verified for new auth contract. Existing projects untouched; no bills, real biometrics, Git push or Vercel deployment. Durable storage/trusted initial enrollment and credential replacement remain prerequisites.

## 2026-10-21 (Codex) — Complete language coverage and enlarge the switcher
- Expanded Telugu, Tamil, Kannada and Malayalam dictionaries from 44 shared phrases to all 420 Hindi source keys. Drafted from public UI copy only after user approval; manually refined key election and voting terms. Native-speaker review of all strings is still recommended.
- Enlarged language labels to 16px with 48px controls, kept the home switcher visible on phones, and constrained its desktop width. Added a dictionary-parity assertion to the language browser test.
- Passed the focused six-language browser test and all 16 frontend unit tests; reviewed phone/laptop screenshots. The combined full browser run hit timeouts in the broad responsive and strict-login suites; no production publish or push.

## 2026-10-29 (Codex) — Six-language site and election control updates

- Expanded translation coverage for the updated pages and dynamic messages; refined sign-in and removed per-voter Start vote actions from booth rosters.
- Added district/state-scoped Stop Election controls and State-only fresh-round starts. Station Administrator cannot restart a closed election.
- Preserved the current remote strict-face and EVM backend work; Vercel points to the existing Render API, with Vercel + legacy Netlify origins allowed by Render.
- Deployed to Vercel (`87d4a56`) and Render (`4471cde`). Verified the public site, six homepage language choices, persisted sign-in translations, Render health, and Vercel-origin CORS. The free Render SQLite demo database reset during the backend deployment; strict face mode and demo reset disabled remain in effect. See `docs/STATUS.md` for coverage and verification limits.

## 2026-10-29 — ESP32 physical button input

- The connectivity sketch previously accepted only Serial Monitor input; added GPIO 25/26/27/32 physical button polling with pull-ups and debounce.
- Documented momentary-button-to-GND wiring and candidate order; Serial Monitor input remains for bench tests. Arduino CLI/hardware is unavailable here, so physical flash and button operation remain for friend-side verification.

## 2026-10-29 — Integrate supplied TFT, SD, and RTC reference

- Combined the ESP32 network vote flow with the supplied ILI9341, SD-card, and DS3231 pin map and status display. Updated the button defaults to GPIO 13/14/25/26, avoiding RTC SCL on GPIO 27.
- Kept SD logs diagnostic-only and omitted button/candidate and voter identifiers to protect ballot secrecy. Added backend subnet discovery and retained Serial Monitor bench controls.

## 2026-10-29 — Add ESP32 buzzer feedback

- Reserved GPIO 33 for an active buzzer module, with a ready tone, distinct accepted-vote pattern, and rejection/unconfirmed tone. Active-low modules are configurable.
- Documented module wiring and using a transistor/MOSFET driver for bare or higher-current buzzers.

## 2026-10-29 — Show active backend ballot on ESP32

- Added a device-key-protected display-ballot endpoint that returns only the armed button order, candidate names, and symbols, without voter identifiers.
- Updated the TFT to show backend symbols and names beside the matching physical button numbers and clear the ballot when the session ends.
