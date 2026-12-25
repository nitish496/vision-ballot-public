// Deliberately overrides NODE_ENV to "production" AND ALLOW_DEMO_RESET to
// "true" BEFORE importing anything from src/ — see demoReset.prodDefault.test.ts
// for why this needs its own file (module-level env caching) and what the
// default (opted-out) case looks like.
//
// This is the actual point of ALLOW_DEMO_RESET: a live demo deployment can
// replay the demo without a terminal DB reset, while everything else that
// "production" is supposed to lock down (auth, role checks, the separate
// EVM-vote simulator) stays exactly as locked down as ever.
process.env.NODE_ENV = "production";
process.env.ALLOW_DEMO_RESET = "true";

import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";

describe("Demo reset in production WITH ALLOW_DEMO_RESET=true", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  test("an ADMIN can reset even though NODE_ENV is production", async () => {
    await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({ name: "Prod Demo Run" });

    const status = await request(app)
      .get("/api/election/status")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);
    const electionId = status.body.data.id as string;

    await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ electionId, voterId: fixtures.voterA1.voterId, candidateId: fixtures.candidate1.id });

    await request(app).post("/api/election/close").set("Authorization", `Bearer ${fixtures.adminToken}`);

    const reset = await request(app)
      .post("/api/dev/election/reset")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);
    expect(reset.status).toBe(200);
    expect(reset.body.data.election.status).toBe("NOT_STARTED");

    // Replayable: the same voter is eligible again immediately after.
    const restarted = await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({});
    expect(restarted.status).toBe(200);

    const verify = await request(app)
      .post("/api/voters/verify")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA1.voterId });
    expect(verify.body.data.eligible).toBe(true);
  });

  test("a Booth Officer still cannot trigger the reset (opt-in doesn't relax auth)", async () => {
    const res = await request(app)
      .post("/api/dev/election/reset")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(res.status).toBe(403);
  });

  test("the EVM-vote simulator STILL isn't mounted — the opt-in is scoped to reset only", async () => {
    const res = await request(app)
      .post("/api/dev/evm/vote")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(res.status).toBe(404);
  });
});
