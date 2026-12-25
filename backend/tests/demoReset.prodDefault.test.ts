// Deliberately overrides NODE_ENV to "production" BEFORE importing anything
// from src/ — env.setup.ts (a Jest setupFile) already ran and gave this file
// its own isolated DATABASE_URL, same as every other test file; only the
// environment createApp() sees for /dev route mounting changes here.
//
// This file covers the default (opted-out) case: a production deployment
// that has NOT set ALLOW_DEMO_RESET should be exactly as locked down as
// before this change — see demoReset.prodOptIn.test.ts for the opt-in case.
// Split into two files because isProd/allowDemoReset are computed once at
// module load, and Jest gives each test FILE (not each describe block) its
// own module registry.
process.env.NODE_ENV = "production";

import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";

describe("Demo reset in production WITHOUT ALLOW_DEMO_RESET (default)", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  test("the reset endpoint is not mounted at all (404, not 403)", async () => {
    const res = await request(app)
      .post("/api/dev/election/reset")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);
    expect(res.status).toBe(404);
  });

  test("the EVM-vote simulator is not mounted either", async () => {
    const res = await request(app)
      .post("/api/dev/evm/vote")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(res.status).toBe(404);
  });
});
