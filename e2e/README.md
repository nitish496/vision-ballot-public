# VoteGuard end-to-end tests

Real browser tests that boot the actual backend and frontend together and
click every button on every page — not mocked, not stubbed. This is what
gives the frontend the same "protected going forward" guarantee the
backend's Jest suite already had: if a future change breaks a button, a
flow, or an escaped-HTML fix, this suite fails instead of someone finding
out by clicking around.

## What it covers

- **01-home.spec.ts** — public landing page: every nav link, the two hero
  CTAs, the header sign-in link, the footer anchor link.
- **02-officer-auth.spec.ts** — role toggle, password-visibility toggle,
  the identity "Check Again" button, "Back to Homepage", wrong-password
  handling, real login as both roles, and the auth redirect for protected
  pages.
- **03-admin-lifecycle.spec.ts** — admin dashboard, Start Election,
  resolving the seeded query, the booth table, logout.
- **04-officer-voting.spec.ts** — officer dashboard: Look Up Voter Status
  (valid + unknown ID), View Verified Candidates, Raise Query, resolving a
  query, the XSS regression check, the full START VOTE flow (verify → pick
  candidate → cast), duplicate-vote rejection, logout.
- **05-results-and-close.spec.ts** — results page before/after the election
  closes, Close Election, CSV/PDF export (real files, checked for real
  content), Reset Demo.
- **06-about-and-nav.spec.ts** — about/hardware page content accuracy, its
  sign-in link, and that every page's nav reaches every other page.

Every one of these was written after manually finding and fixing the bug
it now guards — each test that says "(regression: ...)" in its title is a
real bug this project shipped once, not a hypothetical.

## Running it

From this directory:

```
npm install          # one-time
npx playwright test   # runs everything
```

The Playwright config (`playwright.config.ts`) starts both servers itself
(`backend` on :5000, `frontend` on :3000) and tears them down after — you
don't need to start them by hand first. It points at this sandbox's
pre-installed Chromium directly (see the comment in the config) rather
than downloading one; on a different machine, `npx playwright install`
first (or drop the `executablePath` override) and it'll fetch its own.

**Reset the backend's demo data before a full run** — the suite starts an
election, casts a real vote, closes it, and resets it again, so it wants
to start from the same known seed state each time:

```
cd ../backend && npm run db:reset
```

Tests run **serially, in file order** (`workers: 1` in the config) because
several files build on state the previous one left behind — e.g.
`04-officer-voting` assumes `03-admin-lifecycle` already started an
election. Don't run files in isolation out of order; run the whole suite,
or `db:reset` first if you only want to iterate on one file.

## Why real `alert()`/`prompt()`/`confirm()` dialogs everywhere

The officer/admin pages still use native dialogs for input (see the header
comment in `frontend/stitch-pages/voteguard-api.js`) rather than a proper
modal component, since this is still the raw Stitch HTML shell. Playwright
auto-dismisses native dialogs unless a handler is registered first, so
almost every test that exercises a real flow queues up scripted answers —
see `helpers.ts`'s `queueDialogs()` and the inline `page.on('dialog', ...)`
patterns used where a fixed queue isn't flexible enough. When one of these
prompts becomes a real component instead, these tests are exactly the ones
that'll need rewriting to match — that's expected and fine.

## Why some spec files share one login across all their tests

The backend has a real login rate limiter (20 attempts / 15 min — see
`backend/src/middleware/rateLimit.middleware.ts`). A naive suite that logs
in fresh for every single test hits that limit partway through a full run
and gets a very confusing failure that looks like a broken login button
but is actually the suite behaving like a bot. Files `03`, `04`, and `05`
log in once in `test.beforeAll` and reuse that page/session across all
their tests (removing stale `dialog` listeners between tests, since the
page itself is shared) — both faster and the correct way to test a
rate-limited API. `01`, `02`, and `06` don't need this since they don't
call login more than a couple of times each.
