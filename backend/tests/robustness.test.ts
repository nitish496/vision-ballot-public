import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";
import { signToken } from "../src/utils/jwt";
import { db } from "../src/db/client";
import { voters } from "../src/db/schema";

// Regression tests for bugs found during the Opus review pass. Each of
// these returned a 500 (or a wrong number) before being fixed — they are
// exactly the "breaks on input the frontend will actually send" class this
// project is trying to avoid, so they get permanent coverage.
describe("Robustness regressions", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  test("raising a query with a HUMAN-READABLE voter ID works (not a foreign-key 500)", async () => {
    // The frontend gets "T-VOTER-001-xxxx" back from /api/voters/verify, so
    // that is what it will send here — not an internal UUID.
    const res = await request(app)
      .post("/api/queries")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({
        issue: "Voter photo mismatch",
        description: "Demo reference image looks wrong for this voter.",
        voterId: fixtures.voterA1.voterId,
      });

    expect(res.status).toBe(201);
    // Stored as the internal row id, resolved server-side.
    expect(res.body.data.voterId).toBe(fixtures.voterA1.id);
  });

  test("raising a query with an unknown voter ID is a clean 400, never a 500", async () => {
    const res = await request(app)
      .post("/api/queries")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ issue: "Test", description: "Test", voterId: "NO-SUCH-VOTER-12345" });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  test("an officer cannot attach another booth's voter to a query", async () => {
    const res = await request(app)
      .post("/api/queries")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ issue: "Test", description: "Test", voterId: fixtures.voterA2.voterId });

    expect(res.status).toBe(400);
  });

  test("a stale but validly-signed token (booth no longer exists) gets a 401, not a foreign-key 500", async () => {
    // Simulates the very common dev-time case: `npm run db:reset` while the
    // frontend still holds a token issued against the old rows.
    const staleToken = signToken({
      userId: "ghost-user",
      role: "BOOTH_OFFICER",
      constituencyId: "ghost-constituency",
      boothId: "ghost-booth",
    });

    const res = await request(app)
      .post("/api/queries")
      .set("Authorization", `Bearer ${staleToken}`)
      .send({ issue: "Stale token", description: "Booth no longer exists." });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });

  test("an oversized request body returns 413, not 500", async () => {
    const huge = "a".repeat(1_200_000);
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ username: huge, password: "x" }));

    expect(res.status).toBe(413);
    expect(res.body.success).toBe(false);
  });

  test("turnout counts only REGISTERED voters, not every row in the table", async () => {
    const before = await request(app)
      .get("/api/dashboard/admin")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);
    const baseline = before.body.data.totalRegisteredVoters;

    // Add an unregistered voter — someone who can never legally vote.
    db.insert(voters)
      .values({
        voterId: `T-UNREG-${Date.now()}`,
        name: "Unregistered Probe",
        age: 44,
        constituencyId: fixtures.constituencyA.id,
        pollingBoothId: fixtures.boothA1.id,
        registered: false,
        hasVoted: false,
      })
      .run();

    const after = await request(app)
      .get("/api/dashboard/admin")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);

    // The count must NOT move — an unregistered voter is not a registered voter.
    expect(after.body.data.totalRegisteredVoters).toBe(baseline);
  });
});
