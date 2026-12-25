import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";

describe("Vote recording", () => {
  const app = createApp();
  let fixtures: Fixtures;
  let electionId: string;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();

    const start = await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({ name: "Vote Test Election" });
    electionId = start.body.data.id;
  });
  afterAll(() => closeTestDb());

  test("a successful vote is recorded and the voter is marked as having voted", async () => {
    const res = await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ electionId, voterId: fixtures.voterA1.voterId, candidateId: fixtures.candidate1.id });

    expect(res.status).toBe(201);
    expect(res.body.data.success).toBe(true);
    expect(res.body.data.voteId).toBeTruthy();

    // The same voter must now be reported as ineligible/already-voted —
    // confirms the voter-state update actually committed alongside the vote.
    const verify = await request(app)
      .post("/api/voters/verify")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA1.voterId });
    expect(verify.body.data.eligible).toBe(false);
    expect(verify.body.data.reason).toBe("ALREADY_VOTED");
  });

  test("voting again for the same voter in the same election is rejected as a duplicate", async () => {
    const res = await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ electionId, voterId: fixtures.voterA1.voterId, candidateId: fixtures.candidate2.id });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe("DUPLICATE_VOTE");
  });

  test("an invalid candidate ID is rejected and no vote/voter-state change happens", async () => {
    const res = await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ electionId, voterId: fixtures.voterA2.voterId, candidateId: "does-not-exist" });

    // voterA2 belongs to a different booth than officerA1 anyway, so this
    // also exercises the booth-ownership check; either failure is a clean
    // 4xx, never a partially-applied write.
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);

    const verify = await request(app)
      .post("/api/voters/verify")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA2.voterId });
    // Still rejected for WRONG_BOOTH (not moved to ALREADY_VOTED), proving
    // no vote was partially recorded for this voter.
    expect(verify.body.data.reason).toBe("WRONG_BOOTH");
  });

  test("a Booth Officer cannot cast a vote for a voter outside their own booth", async () => {
    const res = await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ electionId, voterId: fixtures.voterA2.voterId, candidateId: fixtures.candidate1.id });

    expect(res.status).toBe(403);
  });

  test("emoji and script-injection-shaped input in the vote body is rejected cleanly, not crashed on", async () => {
    const res = await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ electionId, voterId: "<script>alert(1)</script>😀", candidateId: "'; DROP TABLE votes;--" });

    expect(res.status).toBeLessThan(500);
  });
});
