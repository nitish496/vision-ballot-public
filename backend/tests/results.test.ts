import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";
import { signToken } from "../src/utils/jwt";

function verifiedResultsToken(fixtures: Fixtures): string {
  return signToken({
    userId: fixtures.stateOfficer.id,
    role: "STATE_ADMIN_ELECTION_OFFICER",
    constituencyId: fixtures.stateOfficer.constituencyId,
    faceVerified: true,
  });
}

function verifiedDeoToken(fixtures: Fixtures, key: "deoX" | "deoY"): string {
  const account = fixtures[key];
  return signToken({
    userId: account.id,
    role: account.role,
    constituencyId: account.constituencyId,
    districtId: account.districtId ?? undefined,
    faceVerified: true,
  });
}

const app = createApp();

// One shared DB connection/migration for the whole file — each describe
// block below seeds its own brand-new constituency via seedBaseFixtures(),
// so the two scenarios stay fully isolated from each other without needing
// to reopen the SQLite connection per block.
beforeAll(() => migrateTestDb());
afterAll(() => closeTestDb());

describe("Results", () => {
  let fixtures: Fixtures;
  let electionId: string;
  let resultsToken: string;

  beforeAll(async () => {
    fixtures = await seedBaseFixtures();
    resultsToken = verifiedResultsToken(fixtures);

    const start = await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({ name: "Results Test Election" });
    electionId = start.body.data.id;
  });

  test("results are unavailable while the election is in progress", async () => {
    const res = await request(app).get(`/api/results?constituencyId=${fixtures.constituencyA.id}`).set("Authorization", `Bearer ${resultsToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(false);

    const dashboard = await request(app)
      .get("/api/dashboard/admin")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);
    expect(dashboard.body.data.resultsAvailable).toBe(false);
    expect(dashboard.body.data.totalVotes).toBeNull();
    expect(dashboard.body.data.candidateSummaries.every((candidate: any) => candidate.votes === null)).toBe(true);
    expect(dashboard.body.data.boothSummaries.every((booth: any) => booth.votes === null)).toBe(true);

    const booth = await request(app)
      .get("/api/dashboard/booth")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(booth.body.data.resultsAvailable).toBe(false);
    expect(booth.body.data.votesCast).toBeNull();
  });

  test("district officer can list only their district and choose a constituency", async () => {
    const scope = await request(app).get("/api/results/scope").set("Authorization", `Bearer ${verifiedDeoToken(fixtures, "deoX")}`);
    expect(scope.status).toBe(200);
    expect(scope.body.data.constituencies.map((c: any) => c.id)).toEqual(
      expect.arrayContaining([fixtures.constituencyA.id, fixtures.constituencyB.id])
    );
    expect(scope.body.data.constituencies).toHaveLength(2);
    const missingChoice = await request(app).get("/api/results").set("Authorization", `Bearer ${verifiedDeoToken(fixtures, "deoX")}`);
    expect(missingChoice.status).toBe(400);
  });

  test("district officer cannot access a constituency outside their district", async () => {
    const res = await request(app)
      .get(`/api/results?constituencyId=${fixtures.constituencyA.id}`)
      .set("Authorization", `Bearer ${verifiedDeoToken(fixtures, "deoY")}`);
    expect(res.status).toBe(403);
  });

  test("booth officer cannot inspect final results even by direct API request", async () => {
    const res = await request(app).get("/api/results").set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(res.status).toBe(403);
  });

  test("cast two votes for the same candidate, then close and check the winner", async () => {
    await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ electionId, voterId: fixtures.voterA1.voterId, candidateId: fixtures.candidate1.id });

    await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ electionId, voterId: fixtures.voterA1b.voterId, candidateId: fixtures.candidate1.id });

    await request(app).post("/api/election/close").set("Authorization", `Bearer ${fixtures.adminToken}`);

    const res = await request(app).get(`/api/results?constituencyId=${fixtures.constituencyA.id}`).set("Authorization", `Bearer ${resultsToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(true);
    expect(res.body.data.totalVotes).toBe(2);
    expect(res.body.data.winner.state).toBe("WINNER");
    expect(res.body.data.winner.candidateId).toBe(fixtures.candidate1.id);
    expect(res.body.data.winner.votes).toBe(2);
  });

  test("CSV export contains aggregate totals, not individual voter choices", async () => {
    const res = await request(app)
      .get(`/api/results/export/csv?constituencyId=${fixtures.constituencyA.id}`)
      .set("Authorization", `Bearer ${resultsToken}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.text).toContain("Candidate One");
    expect(res.text).not.toContain(fixtures.voterA1.voterId);
  });

  test("PDF export returns a real PDF file", async () => {
    const res = await request(app)
      .get(`/api/results/export/pdf?constituencyId=${fixtures.constituencyA.id}`)
      .set("Authorization", `Bearer ${resultsToken}`);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(Buffer.from(res.body).slice(0, 4).toString()).toBe("%PDF");
  });

  describe.each(["/api/results", "/api/results/export/csv", "/api/results/export/pdf"])("%s authorization", (endpoint) => {
    test.each(["admin", "deoY", "officerA1"] as const)("denies role %s when outside results access", async (accountKey) => {
      const account = fixtures[accountKey];
      const token = signToken({
        userId: account.id,
        role: account.role,
        constituencyId: account.constituencyId,
        districtId: account.districtId ?? undefined,
        boothId: account.boothId ?? undefined,
        faceVerified: true,
      });
      const url = accountKey === "deoY" ? `${endpoint}?constituencyId=${fixtures.constituencyA.id}` : endpoint;
      const res = await request(app).get(url).set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("FORBIDDEN");
    });

    test("denies the state officer without face verification", async () => {
      const res = await request(app).get(endpoint)
        .set("Authorization", `Bearer ${fixtures.stateOfficerToken}`);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe("FACE_VERIFICATION_FAILED");
    });
  });
});

describe("Results — tie handling", () => {
  let fixtures: Fixtures;
  let resultsToken: string;

  beforeAll(async () => {
    fixtures = await seedBaseFixtures();
    resultsToken = verifiedResultsToken(fixtures);

    const start = await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({ name: "Tie Test Election" });
    const electionId = start.body.data.id;

    await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ electionId, voterId: fixtures.voterA1.voterId, candidateId: fixtures.candidate1.id });

    await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ electionId, voterId: fixtures.voterA1b.voterId, candidateId: fixtures.candidate2.id });

    await request(app).post("/api/election/close").set("Authorization", `Bearer ${fixtures.adminToken}`);
  });

  test("a tie is reported explicitly, never arbitrarily broken", async () => {
    const res = await request(app).get(`/api/results?constituencyId=${fixtures.constituencyA.id}`).set("Authorization", `Bearer ${resultsToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.winner.state).toBe("TIE");
    expect(res.body.data.winner.candidates).toHaveLength(2);
    const ids = res.body.data.winner.candidates.map((c: any) => c.candidateId).sort();
    expect(ids).toEqual([fixtures.candidate1.id, fixtures.candidate2.id].sort());
  });
});
