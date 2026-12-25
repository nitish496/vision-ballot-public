import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";

describe("Voter verification", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  function verify(voterId: string) {
    return request(app)
      .post("/api/voters/verify")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId });
  }

  test("a valid, eligible voter (officer's own booth) is eligible", async () => {
    const res = await verify(fixtures.voterA1.voterId);
    expect(res.status).toBe(200);
    expect(res.body.data.eligible).toBe(true);
    expect(res.body.data.voter.voterId).toBe(fixtures.voterA1.voterId);
    // Only the documented fields — no faceReferenceImage, no internal DB id.
    expect(res.body.data.voter.faceReferenceImage).toBeUndefined();
  });

  test("a nonexistent voter ID returns NOT_FOUND, not a crash", async () => {
    const res = await verify("NO-SUCH-VOTER-999");
    expect(res.status).toBe(200);
    expect(res.body.data.eligible).toBe(false);
    expect(res.body.data.reason).toBe("NOT_FOUND");
  });

  test("a voter registered to a different booth (same constituency) is rejected", async () => {
    const res = await verify(fixtures.voterA2.voterId);
    expect(res.body.data.eligible).toBe(false);
    expect(res.body.data.reason).toBe("WRONG_BOOTH");
  });

  test("a voter from a different constituency entirely is rejected", async () => {
    const res = await verify(fixtures.voterB1.voterId);
    expect(res.body.data.eligible).toBe(false);
    expect(res.body.data.reason).toBe("WRONG_CONSTITUENCY");
  });

  test("an unregistered voter is rejected", async () => {
    const res = await verify(fixtures.voterUnregistered.voterId);
    expect(res.body.data.eligible).toBe(false);
    expect(res.body.data.reason).toBe("NOT_REGISTERED");
  });

  test("a voter who has already voted is rejected with ALREADY_VOTED", async () => {
    const res = await verify(fixtures.voterAlreadyVoted.voterId);
    expect(res.body.data.eligible).toBe(false);
    expect(res.body.data.reason).toBe("ALREADY_VOTED");
  });

  test("emoji, whitespace-only, and 1000-character voter IDs never crash the endpoint", async () => {
    for (const voterId of ["😀🔥💀", "   ", "x".repeat(1000)]) {
      const res = await verify(voterId);
      expect(res.status).toBeLessThan(500);
    }
  });
});
