# Vision Ballot — Agent Entry Point

Read this file first, every session. It's the map — details live in `/docs/`, read only the doc you need.

## What this project is

"Vision Ballot" — a biometric digital EVM (voting machine) concept, originally built as a 12-slide
academic presentation (see `/docs/BACKGROUND.md`). Now expanding into a **demo website**: not a toy,
not "regular vibecoded slop" — a solid, hard-to-break foundation that won't need constant rework.

Nitish is still sending full requirements (features, flows, exact scope). **Do not invent features
or build screens ahead of that spec.** Until then: scaffold, harden, and prepare — don't guess at
product decisions.

## Non-negotiable engineering bar

Nitish's own words: it must not be a website that "crashes if I add an emoji in the password or
search box" or "breaks one thing to fix another" or can be "fucked with by tweaking the URL."
Concretely, every agent must:

- Validate and sanitize ALL input (query params, route params, body, headers) server-side with a
  schema (Zod) — never trust the client, never assume ASCII/no-emoji/length.
- Never let one endpoint's bug take down the process — centralized error handling middleware,
  no unhandled promise rejections, no raw `JSON.parse`/array-index access without guards.
- Treat every URL param and route as attacker-controlled: authz checks on every protected route,
  no trusting client-sent IDs/roles.
- Prefer boring, well-tested libraries over clever ones. No half-finished abstractions.
- Every feature ships with at least a basic test before being marked done in the changelog.

## Stack (decided, don't re-litigate without reason)

- Frontend: **Next.js (React + TypeScript)** — app router, solid defaults, easy to demo.
- Backend: **Node.js + Express + TypeScript** — separate service, REST API.
- Validation: **Zod** on every input boundary (frontend forms AND backend routes).
- DB: **SQLite via Prisma** for the demo (zero-config, still real schema/migrations; swappable
  for Postgres later without rewrites since Prisma abstracts it).
- Auth: session-based, passwords hashed with bcrypt, no rolling-your-own crypto.

Full rationale in `/docs/ARCHITECTURE.md`.

## Docs map — read only what you need

- `/docs/BACKGROUND.md` — original presentation project context (problem, stats, deck details).
- `/docs/ARCHITECTURE.md` — stack rationale, folder layout, data model, API contract.
- `/docs/CONVENTIONS.md` — coding conventions, validation patterns, error handling patterns.
- `/docs/CHANGELOG.md` — **append-only agent activity log.** Every agent, after every change,
  adds one entry here (see format inside). This is how agents/models hand off context to each
  other without re-reading the whole codebase.
- `/docs/STATUS.md` — current state: what's built, what's in progress, what's blocked/pending
  from Nitish. Check this first to know where things stand.
- `/docs/MODEL_GUIDE.md` — when to suggest switching models (Nitish switches manually).

## Token discipline

- Don't re-read files you already have open in context this session.
- Don't re-explain the whole project in responses — assume CLAUDE.md + STATUS.md context is known.
- Prefer targeted Edit over rewriting whole files.
- Keep changelog entries short (3-6 lines): what changed, why, what's next. Not a diff dump.
- Batch related small changes into one changelog entry instead of one entry per file.

## Working agreement

- Ask Nitish when a product decision is ambiguous — don't silently assume and build the wrong thing.
- Update `/docs/STATUS.md` and append to `/docs/CHANGELOG.md` after any real change (not for
  read-only exploration).
- Flag in your response (not silently) when a task would go faster/better on a different model —
  see `/docs/MODEL_GUIDE.md`.
