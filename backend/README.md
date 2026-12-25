# VoteGuard Backend

VoteGuard is a digital election portal — the software/backend companion to a physical
Arduino-based Electronic Voting Machine (EVM) concept. **This is a 2nd-year Computer Science
engineering coursework prototype, not a production election system.**

This directory contains the **backend**. The current frontend is in `../frontend`,
and the ESP32 WiFi integration is mounted at `/api/evm`. The serial adapter
interface remains a placeholder; it is not the active WiFi integration.

## Prototype limitations — read this first

- **Face verification is simulated/prototype-scale.** It does not perform real biometric
  matching. It deterministically checks whether the logged-in user has a demo reference image
  on file and returns a success/failure response, so the rest of the system (and a demo) can
  exercise both states genuinely. See `src/services/faceVerification.service.ts`. **It is also
  enforced**, not just supported: a Booth Officer's login token cannot verify a voter or cast a
  vote until they have successfully called `POST /api/auth/face-verify`, which returns a new
  token carrying that proof (see "Face verification gate" below). This matches the flow the
  spec's own diagram lays out (Login → Face Verification → ... → Record Vote).
- **All data is fictional/demo data.** No real voters, no real government records.
- **Arduino integration is currently an abstraction, not a real serial connection.** See
  "Arduino integration" below. `POST /api/dev/evm/vote` simulates a hardware vote event for
  development/demo purposes only and is never mounted when `NODE_ENV=production`.
- This system does **not** connect to Aadhaar, any national voter database, or any real
  Election Commission infrastructure — nor does it claim to.

## Architecture

Dependency installs use the project `.npmrc` to disable install scripts:
`better-sqlite3` 13 includes platform binaries, so npm's implicit native
rebuild is unnecessary. Node 24+ is recommended for the local test setup.
Do not run `npm rebuild` just to install Windows compiler tools; first
verify `node -e "const D=require('better-sqlite3');new D(':memory:').close()"`.

```
Frontend (not in this repo)
        |  REST API + Server-Sent Events
        v
Express routes -> middleware (auth/rbac/validation) -> controllers
        v
Services (business rules: election state, vote eligibility, results, ...)
        v
Repositories (typed, parameterized queries)
        v
SQLite (via Drizzle ORM)
        ^
        |  (today: POST /api/dev/evm/vote simulates this)
Future: EVMAdapter -> VoteEventHandler -> the same services above
```

**A note on the ORM.** The original spec called for Prisma. This backend was built inside a
sandboxed environment whose network allowlist blocks Prisma's engine-binary download host, so
`prisma generate` could not fetch its query engine. **Drizzle ORM** (running directly on
`better-sqlite3`, no binary download step) was used instead — it gives the same guarantees this
project needs: a typed schema as the single source of truth (`src/db/schema.ts`), real migrations
(`drizzle-kit`, output in `drizzle/`), and DB-level constraints (unique indexes, foreign keys,
`NOT NULL`) rather than relying on application code alone. If your own machine can reach Prisma's
binaries, swapping back is a contained change (schema + `src/db/client.ts` + repositories).

## Installation

```bash
cd backend
npm install
cp .env.example .env
# then edit .env — at minimum set a real JWT_SECRET, e.g.:
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## Database setup

```bash
npm run db:generate   # regenerate SQL migrations from src/db/schema.ts (only needed after schema changes)
npm run db:migrate    # apply migrations to dev.db
npm run db:seed       # load fictional demo data (admin01, officer01, booths, candidates, voters)
npm run db:reset      # wipe dev.db and redo both of the above, in one step
```

## Run

```bash
npm run dev     # ts-node-dev, auto-reload
npm run build   # compile to dist/
npm start        # run compiled output
npm test         # run the Jest + Supertest suite (each test file gets its own throwaway SQLite file)
```

Server listens on `PORT` from `.env` (default `5000`). Health check: `GET /health`.

## Demo credentials

```
Admin:
  admin01 / Admin@123   (constituency: Vijayawada Central)

Booth Officer:
  officer01 / Officer@123   (booth: VB-101, same constituency)
```

## API overview

All responses are JSON with the shape `{ "success": true, "data": ... }` or
`{ "success": false, "code": "...", "message": "...", "details": [...] }`. Authenticated routes
expect `Authorization: Bearer <token>` from `POST /api/auth/login`.

| Method | Path | Auth | Role | Notes |
|---|---|---|---|---|
| POST | `/api/auth/login` | none | — | rate-limited; returns `{ token, user }` |
| POST | `/api/auth/face-verify` | required | any | body: `{ attempt?, descriptor? }`; real match when `descriptor` given, else prototype-scale |
| GET | `/api/election/status` | required | any | status for your own constituency |
| POST | `/api/election/start` | required | ADMIN | `NOT_STARTED -> IN_PROGRESS` only |
| POST | `/api/election/close` | required | ADMIN | `IN_PROGRESS -> CLOSED` only |
| POST | `/api/voters/verify` | required + face-verified | BOOTH_OFFICER | body: `{ voterId }`; scoped to your booth |
| GET | `/api/candidates` | required | any | your constituency's candidates |
| GET | `/api/candidates/:id` | required | any | 404 if not in your constituency |
| POST | `/api/votes` | required + face-verified | BOOTH_OFFICER | body: `{ electionId, voterId, candidateId }` |
| GET | `/api/dashboard/admin` (alias `/api/admin/dashboard`) | required | ADMIN | constituency-wide stats |
| GET | `/api/dashboard/booth` (alias `/api/booth/dashboard`) | required | BOOTH_OFFICER | your booth's stats |
| POST | `/api/queries` | required | any | Officer: own booth only; Admin: must supply `boothId` |
| GET | `/api/queries` | required | any | Admin: all in constituency; Officer: own booth |
| GET | `/api/queries/:id` | required | any | 403 if outside your scope |
| PATCH | `/api/queries/:id/resolve` | required | ADMIN | body: `{ resolutionNote }` |
| GET | `/api/results` | required | any | `{ available: false }` until election is CLOSED |
| GET | `/api/results/export/csv` | required | any | aggregate-only CSV |
| GET | `/api/results/export/pdf` | required | any | aggregate-only PDF |
| GET | `/api/events` | required | any | Server-Sent Events stream of `VOTE_RECORDED`/`ELECTION_CLOSED` |
| POST | `/api/dev/evm/vote` | required | BOOTH_OFFICER | **DEV ONLY** — simulated hardware vote, disabled when `NODE_ENV=production` |
| POST | `/api/dev/election/reset` | required | ADMIN | **DEV ONLY** — clears votes, un-marks voters, sets election back to `NOT_STARTED` so the demo can be run again. Disabled when `NODE_ENV=production` |

**Note on voter IDs:** everywhere the API takes a `voterId` — `/api/voters/verify`,
`/api/votes`, `/api/queries` — it means the **human-readable** voter ID (e.g. `VG-0001`), the
same value `/api/voters/verify` returns. You never need to pass internal database UUIDs.

### Example: login

```
POST /api/auth/login
{ "username": "officer01", "password": "Officer@123" }

200 -> { "success": true, "data": { "token": "...", "user": { "id": "...", "username": "officer01", "role": "BOOTH_OFFICER", ... } } }
401 -> { "success": false, "code": "UNAUTHENTICATED", "message": "Invalid username or password." }
```

### Face verification gate

`POST /api/auth/login` returns a token that can browse most read-only endpoints but is
deliberately **not enough** to verify a voter or cast a vote. To unlock those, call:

```
POST /api/auth/face-verify
Authorization: Bearer <login token>
{ "consent": true, "presenceDetected": true }

200 -> { "success": true, "data": { "verified": true, "message": "Face detected. Account access is based on your password; this is not identity verification.", "token": "<NEW token>" } }
```

The response's `token` — not the original login token — is what the frontend must use for
`POST /api/voters/verify` and `POST /api/votes` from then on. Calling either of those with a
token that hasn't passed face-verify returns:

```
401 -> { "success": false, "code": "FACE_VERIFICATION_FAILED", "message": "Face verification is required before this action. Call POST /api/auth/face-verify first." }
```

If verification fails (`verified: false` — happens when a user has no demo face reference on
file, or the request includes `{ "attempt": "FORCE_FAIL" }` for testing), no new token is
issued, so the officer stays locked out of voting-related actions until it succeeds.

**Officer sign-in camera step.** `officer-auth.html` requests camera access only after explicit
consent. It detects face presence in the browser and sends only `consent` and
`presenceDetected` booleans to the API. Camera frames and face descriptors stay on the device.
This is not identity verification, liveness detection, or photo-spoof protection. The officer's
username and password authenticate the account; the camera check is a prototype presence gate.
The presence flag comes from the browser and is not cryptographic proof of a live camera, so this
flow must not be treated as production-grade election security.

**Optional enrolled-face matching API.** A live descriptor can still be submitted by a separate
client that uses the enrollment workflow:

```
POST /api/auth/face-verify
Authorization: Bearer <login token>
{ "consent": true, "descriptor": [0.12, -0.03, ... 128 numbers total] }
```

The **first** descriptor ever sent for an officer is stored as their reference (self-enrollment
— there are no real photos of the demo officers to compare against) and the call succeeds.
Every call after that is compared to the stored one with a euclidean-distance threshold (0.6,
the value face-api.js's own docs recommend); a clear mismatch returns `verified: false` without
touching the stored enrollment. Send `{ "attempt": "RESET_FACE" }` (no `descriptor`) to clear a
stored enrollment so the next real capture re-enrolls from scratch. None of this affects a
caller that never sends `descriptor` — that's the original simulated path above, unchanged.

### Example: cast a vote

```
POST /api/votes
Authorization: Bearer <officer token>
{ "electionId": "...", "voterId": "VG-0001", "candidateId": "..." }

201 -> { "success": true, "data": { "success": true, "voteId": "...", "timestamp": "..." } }
409 -> { "success": false, "code": "DUPLICATE_VOTE", "message": "This voter has already cast a vote in this election." }
409 -> { "success": false, "code": "INVALID_ELECTION_STATE", "message": "Voting is only allowed while the election is in progress." }
403 -> { "success": false, "code": "FORBIDDEN", "message": "This voter is not assigned to your polling booth." }
```

Error codes map to HTTP status consistently: `400` validation, `401` unauthenticated, `403`
forbidden, `404` not found, `409` conflict/duplicate/invalid-state, `500` unexpected (never
leaks internals — see `src/middleware/errorHandler.middleware.ts`).

## Arduino integration abstraction

Nothing here fakes a physical serial connection — the spec is explicit that we shouldn't. What
exists is the seam a real integration will plug into:

- **`src/evm/EVMAdapter.ts`** — the hardware-facing interface (`connect`/`disconnect`/
  `isConnected`). Today it's `NotImplementedEVMAdapter`, which throws if you try to use it as a
  real adapter. When real hardware exists, implement this interface (e.g.
  `SerialEVMAdapter` using the `serialport` package) and have it parse hardware messages.
- **`src/evm/VoteEventHandler.ts`** — the single entry point a hardware event (real or
  simulated) uses to reach the same validated, transactional vote-recording path a normal API
  request goes through. A future adapter parses a hardware message into
  `{ electionId, voterId, candidateId }` plus an operator identity, then calls this.
- **`src/evm/EVMEventService.ts`** + **`src/events/eventBus.ts`** — publish/subscribe for
  "something happened" (a vote recorded, an election closed), consumed today by the SSE stream
  at `GET /api/events`.
- **`POST /api/dev/evm/vote`** — a stand-in for a hardware message during development. It is
  still authenticated as a Booth Officer and still runs every eligibility check `vote.service`
  performs; it's a substitute for the missing serial-port message, not a bypass. Not mounted
  when `NODE_ENV=production`.

## Connecting a future React frontend

1. Point it at `http://localhost:5000/api` (or wherever you deploy this).
2. Store the JWT from `POST /api/auth/login` in memory or a secure cookie — not in a way that
   survives XSS (avoid `localStorage` for anything beyond a demo).
3. Send `Authorization: Bearer <token>` on every subsequent request.
4. For live vote counts, open an `EventSource` against `GET /api/events` (remember to send the
   `Authorization` header — most `EventSource` polyfills support this; the native browser
   `EventSource` does not send custom headers, so either proxy it through a same-origin route
   that attaches the header server-side, or use a small `fetch`-based SSE client).
5. Set `CORS_ORIGIN` in `.env` to the frontend's origin (e.g. `http://localhost:3000`).

## Database integrity & cleanup

Beyond schema-level constraints (unique indexes, foreign keys), `npm run db:audit` runs a
standalone integrity check against `dev.db`:

```bash
npm run db:audit     # integrity check — exits non-zero if it finds anything
npm run db:vacuum    # reclaims space from deleted/updated rows, refreshes query-planner stats
npm run db:clean     # both, in order
```

The audit (`src/db/audit.ts`) checks three layers, deliberately not trusting the schema alone:

1. **Structural** — SQLite's own `PRAGMA integrity_check`.
2. **Referential** — `PRAGMA foreign_key_check`, plus the same relationships re-checked as
   explicit `LEFT JOIN` queries (belt-and-braces: if a foreign key were ever missed in a schema
   change, this still catches it) and every `UNIQUE` constraint re-verified directly, including
   the one that stops duplicate votes.
3. **Logical consistency** — things no constraint can express: a voter marked `hasVoted` with
   no matching `Vote` row (or the reverse — either means the vote-recording transaction was
   somehow bypassed), an election's status not matching its timestamps
   (`IN_PROGRESS` with no `startTime`, etc.), a vote whose recorded constituency doesn't match
   its voter or candidate, a voter or booth officer assigned to a booth outside their own
   constituency, and password hashes that aren't shaped like real bcrypt output.

It was verified against deliberately corrupted copies of the database during review — every
planted problem (orphaned rows, inconsistent state, a fake password hash) was caught before
being trusted against the real one. Current `dev.db`: `0 error(s), 0 warning(s)`.

## Running the demo more than once

A closed election can never be reopened — that's the correct rule, and it's enforced. But it
means one database gives you exactly one demo run. To replay the whole flow (for practice, or
for a second panel of judges) you have two options:

```bash
npm run db:reset          # terminal: wipes and reseeds everything
```

or, without leaving the app, `POST /api/dev/election/reset` as an admin — it clears the votes,
un-marks the voters, and puts the election back to `NOT_STARTED` in a single transaction. It's
mounted only when `NODE_ENV` is not `production`, requires an ADMIN token, and the service
itself refuses to run in production. The spec explicitly allows this one exception to election
immutability (section 4) for exactly this purpose.

## Testing

`npm test` runs the full Jest + Supertest suite (51 tests): login success/failure, RBAC 401/403,
the face-verification gate (unverified tokens blocked from voter-verify/vote, a successful
verify unlocking a fresh token, a no-face-reference user never getting one),
election state transitions (including rejecting invalid ones), voter verification for every
rejection reason (not found, wrong booth, wrong constituency, unregistered, already voted), vote
recording plus duplicate-vote rejection at the application level, booth-ownership enforcement,
query creation/listing/resolution with role scoping, and results — including the
unavailable-until-closed rule, winner calculation, and explicit tie reporting. Several tests also
throw emoji, script-injection-shaped strings, and oversized input at the API to confirm nothing
above a clean 4xx ever comes back.

`tests/robustness.test.ts` holds regression coverage for bugs caught during review — foreign-key
crashes from human-readable voter IDs, stale tokens surviving a database reset, oversized
payloads, and turnout being computed against unregistered voters. A 536-request adversarial
sweep across every endpoint (garbage bodies, wrong types, injection-shaped params, bad and
missing tokens) returns zero 5xx responses.

## Project structure

```
src/
  app.ts / server.ts       Express app wiring + entry point
  config/                  env loading & validation
  db/                      Drizzle schema, client, migration runner, seed script
  controllers/             thin HTTP-layer glue — no business logic
  routes/                  route definitions, wiring middleware + validation + controllers
  middleware/              auth, RBAC, request validation, centralized error handling, rate limiting
  services/                business rules — election state machine, vote eligibility & recording,
                           results/winner calculation, dashboards, queries, audit logging
  repositories/            typed Drizzle queries, one file per resource
  validators/              Zod schemas, one file per resource
  types/                   shared TS types (JWT payload, Express Request augmentation)
  events/                  in-process event bus + SSE endpoint
  evm/                     Arduino integration abstraction (see above)
  errors/                  the one AppError type every layer throws
tests/                     Jest + Supertest suite
drizzle/                   generated SQL migrations (source of truth: src/db/schema.ts)
```
