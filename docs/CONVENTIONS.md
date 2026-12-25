# Conventions

## Validation (the #1 rule on this project)

Every boundary where untrusted data enters — HTTP body, query string, route param, header —
gets a Zod schema before that data touches any logic. No exceptions, no "it's just a demo so I'll
skip it." This is the specific failure mode Nitish called out (site crashing on emoji in a search
box, breaking via URL tampering) — treat it as the top priority on every PR, not a nice-to-have.

```ts
// pattern: schema first, parse at the edge, typed data everywhere after
const searchQuerySchema = z.object({
  q: z.string().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
router.get("/search", validate({ query: searchQuerySchema }), searchHandler);
```

- Strings: always set a `.max()`. Never assume ASCII — emoji/unicode must be handled, not crash.
- Numbers from query/params: `z.coerce.number()`, with explicit bounds.
- IDs: validate shape (e.g. `z.string().uuid()` or `z.coerce.number().int().positive()`) before
  hitting the DB — never interpolate raw params into a query.

## Error handling

- Async route handlers wrapped (e.g. an `asyncHandler` util) so rejected promises reach the
  central error middleware instead of crashing the process or hanging the request.
- Central error middleware returns a consistent JSON error shape, logs internally, never leaks
  stack traces to the client.
- No silent `catch {}` blocks — log or rethrow, never swallow.

## Auth / authorization

- **Updated from the original plan**: auth is JWT-based, not session-based — the VoteGuard
  backend spec was explicit about this. Passwords hashed with bcryptjs (12 salt rounds).
- The JWT carries only `userId`, `role`, `constituencyId`, `boothId` — nothing sensitive (no
  name, no face-reference path).
- Every protected route re-checks the token's role/identity server-side — never trust a
  client-sent `userId`, `role`, `constituencyId`, or `boothId` field in the request body.

## Code style

- TypeScript strict mode on, both frontend and backend.
- One Zod schema file per resource in `backend/src/schemas/`, imported by both the route and
  (via a shared package or copy, TBD) the frontend form.
- Business logic lives in `services/`, not in route handlers — keeps handlers thin and testable.
- Prefer explicit over clever. A junior dev (or a fresh agent with no memory) should be able to
  read a file top to bottom and understand it without jumping around.

## Database — keep it clean

- Normalize the schema (no duplicated/derived data sitting in multiple tables unless there's a
  clear performance reason, noted in a comment when it happens).
- Every table: explicit primary key, explicit foreign keys, NOT NULL on anything that must
  always have a value, sensible `UNIQUE` constraints (e.g. voter ID, the (electionId, voterId)
  pair that stops duplicate votes) enforced at the DB level, not just in app code.
- Consistent naming: snake_case columns in SQLite, camelCase field names in the Drizzle schema
  (`src/db/schema.ts`), `createdAt`/`updatedAt` on every table that needs them.
- No seed/test/dummy rows in real migrations — seed data lives in a separate `src/db/seed.ts`,
  clearly marked as demo/fictional data, easy to wipe and regenerate (`npm run db:reset`).
- **ORM note**: the plan was Prisma, but this sandbox's network allowlist blocks Prisma's
  engine-binary download, so the VoteGuard backend uses **Drizzle ORM + better-sqlite3** instead —
  same guarantees (typed schema as source of truth, real migrations via `drizzle-kit`, DB-level
  constraints), no binary download step. Every schema change goes through `npm run db:generate`
  + `npm run db:migrate` — no hand-edited DB state.
- Add indexes on columns used in lookups/filters once those queries exist — don't guess indexes
  speculatively before the access patterns are known. (The VoteGuard schema already indexes the
  columns its known queries use — see `src/db/schema.ts`.)
- **Don't just trust the schema — verify it.** `backend/src/db/audit.ts` (`npm run db:audit`)
  independently re-checks referential integrity and every UNIQUE constraint, plus catches
  logical inconsistency no constraint can express (a `hasVoted` flag with no matching vote row,
  an election status that doesn't match its timestamps, a row assigned across a constituency
  boundary it shouldn't cross). Run it after any change that touches vote recording, election
  state, or the schema itself. `npm run db:vacuum` reclaims space and refreshes query-planner
  stats; `npm run db:clean` runs both.

## Testing

- Every new endpoint gets at least one test covering: happy path, and one adversarial input
  (empty string, emoji/unicode, oversized string, wrong type, missing field).
- Don't mark a feature "done" in the changelog without this minimum coverage.
