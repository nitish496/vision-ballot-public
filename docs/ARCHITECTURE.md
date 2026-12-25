# Architecture

## Product name note

The coding project built under Vision Ballot is called **VoteGuard** — a digital election
portal / EVM companion backend. "Vision Ballot" is the umbrella (originally the presentation
project, see BACKGROUND.md); VoteGuard is the actual software being built. Backend lives in
`backend/`.

## Stack actually used

Nitish sent a detailed backend spec (see `backend/README.md` for the full writeup) that
superseded the earlier placeholder stack below in two ways: auth is **JWT-based** (not
sessions — the spec was explicit), and the ORM is **Drizzle**, not Prisma:

- **Express + TypeScript** — REST API, no framework magic.
- **Drizzle ORM + better-sqlite3** — originally speced as Prisma, but this sandbox's network
  allowlist blocks Prisma's engine-binary host, so `prisma generate` couldn't fetch its query
  engine. Drizzle runs directly on better-sqlite3 with no binary download step, and gives the
  same guarantees: typed schema as source of truth (`backend/src/db/schema.ts`), real migrations
  (`drizzle-kit`, output in `backend/drizzle/`), DB-level unique/foreign-key/NOT NULL constraints.
- **Zod** — every input boundary validated server-side, per CONVENTIONS.md.
- **JWT (jsonwebtoken) + bcryptjs** — stateless auth; token carries only userId/role/
  constituencyId/boothId, nothing sensitive.
- **Server-Sent Events** — live vote-count updates (`GET /api/events`), no WebSocket
  infrastructure needed for a local prototype.
- **pdfkit** — real PDF export for results, pure JS, no binary dependency.

Frontend: still TBD — Nitish is designing it in Google Stitch. This repo's backend is
frontend-agnostic (plain REST + SSE), so it doesn't block on that.

## Folder layout

```
vision-ballot/
  CLAUDE.md
  docs/
  backend/            VoteGuard backend — see backend/README.md for full detail
    src/
      app.ts, server.ts
      config/          env loading & validation
      db/              Drizzle schema, client, migrations, seed script
      controllers/ routes/ middleware/ services/ repositories/ validators/ types/
      events/          SSE + in-process event bus
      evm/             Arduino integration abstraction (adapter interface, not a real serial link)
      errors/
    tests/             Jest + Supertest, 39 tests as of the initial build
    drizzle/           generated SQL migrations
  frontend/            not started — design happening in Google Stitch
```

## API contract

Full endpoint-by-endpoint reference (method, auth, role, request/response shape, error codes)
lives in `backend/README.md` — not duplicated here to avoid two copies drifting out of sync.
Data model lives in `backend/src/db/schema.ts` (the single source of truth) with a plain-English
summary also in that README.

## Error handling pattern

- Every route handler wrapped (`asyncHandler`) so thrown/rejected errors reach one central
  Express error-handling middleware — no route can crash the process.
- All input parsed through a Zod schema before touching business logic; failed parse → 400 with
  a structured error, never a stack trace leaked to the client. Malformed JSON bodies get the
  same clean 400 treatment, not a 500.
- No endpoint trusts a client-supplied ID/role without re-checking against the JWT server-side —
  verified concretely: booth officers can't vote for other booths, admins can't touch other
  constituencies, tested in `backend/tests/`.
