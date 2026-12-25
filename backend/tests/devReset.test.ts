import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";
import { voteRepository } from "../src/repositories/vote.repository";

// The legacy dev reset endpoint remains admin-only. State Administrative
// Officers own new rounds; prior ballots remain attached to the closed round.
describe("Election round restart", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  async function currentElectionId() {
    const res = await request(app)
      .get("/api/election/status")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);
    return res.body.data.id as string;
  }

  test("a Booth Officer cannot trigger the reset", async () => {
    const res = await request(app)
      .post("/api/dev/election/reset")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(res.status).toBe(403);
  });

  test("a new round resets voter eligibility and retains the closed round ballots", async () => {
    // --- First run: start, vote, close.
    await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({ name: "First Run" });

    const electionId = await currentElectionId();

    const firstVote = await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ electionId, voterId: fixtures.voterA1.voterId, candidateId: fixtures.candidate1.id });
    expect(firstVote.status).toBe(201);

    await request(app).post("/api/election/close").set("Authorization", `Bearer ${fixtures.adminToken}`);

    // --- New round: the voter is eligible again and the closed ballot remains stored.
    const restarted = await request(app)
      .post("/api/election/control/start")
      .set("Authorization", `Bearer ${fixtures.stateOfficerToken}`)
      .send({ constituencyId: fixtures.constituencyA.id, name: "Second Run" });
    expect(restarted.status).toBe(200);
    expect(restarted.body.data.status).toBe("IN_PROGRESS");
    expect(restarted.body.data.id).not.toBe(electionId);
    expect(voteRepository.countByElection(electionId)).toBe(1);

    const verify = await request(app)
      .post("/api/voters/verify")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA1.voterId });
    expect(verify.body.data.eligible).toBe(true);

    const secondVote = await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({
        electionId: await currentElectionId(),
        voterId: fixtures.voterA1.voterId,
        candidateId: fixtures.candidate2.id,
      });
    expect(secondVote.status).toBe(201);

    // And duplicate protection still works in the second run.
    const dupe = await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({
        electionId: await currentElectionId(),
        voterId: fixtures.voterA1.voterId,
        candidateId: fixtures.candidate1.id,
      });
    expect(dupe.status).toBe(409);
    expect(dupe.body.code).toBe("DUPLICATE_VOTE");
  });
});
