import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";

// The booth roll exists so an operator doesn't have to already know which
// voter IDs are valid AND which belong to this booth. It must stay scoped to
// the officer's own booth and must not leak biometric data.
describe("booth roll", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  test("an officer gets the voters for their own booth, with voted status", async () => {
    const res = await request(app)
      .get("/api/voters/roll")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);

    expect(res.status).toBe(200);
    const ids = res.body.data.voters.map((v: { voterId: string }) => v.voterId);
    expect(ids).toContain(fixtures.voterA1.voterId);
    expect(ids).toContain(fixtures.voterAlreadyVoted.voterId);
    const voted = res.body.data.voters.find(
      (v: { voterId: string }) => v.voterId === fixtures.voterAlreadyVoted.voterId
    );
    expect(voted.hasVoted).toBe(true);
    expect(res.body.data.voters.every((v: { name: string }) => typeof v.name === "string")).toBe(true);
  });

  test("it never includes another booth's voters, or another constituency's", async () => {
    const res = await request(app)
      .get("/api/voters/roll")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);

    const ids = res.body.data.voters.map((v: { voterId: string }) => v.voterId);
    expect(ids).not.toContain(fixtures.voterA2.voterId); // same constituency, different booth
    expect(ids).not.toContain(fixtures.voterB1.voterId); // different constituency
  });

  test("it never leaks face data or internal row ids", async () => {
    const res = await request(app)
      .get("/api/voters/roll")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);

    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/descriptor/i);
    expect(body).not.toMatch(/faceReferenceImage/i);
    for (const v of res.body.data.voters) {
      expect(v.id).toBeUndefined();
      // A yes/no "is a face on record" flag is fine and useful; the face itself is not.
      expect(typeof v.faceEnrolled).toBe("boolean");
    }
  });

  test("search filters by voter ID or name", async () => {
    const byName = await request(app)
      .get("/api/voters/roll?q=" + encodeURIComponent("Fixture Voter One"))
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(byName.body.data.voters.length).toBeGreaterThan(0);
    expect(
      byName.body.data.voters.every((v: { name: string }) => /fixture voter one/i.test(v.name))
    ).toBe(true);

    const byId = await request(app)
      .get("/api/voters/roll?q=" + encodeURIComponent(fixtures.voterA1.voterId))
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(byId.body.data.voters.map((v: { voterId: string }) => v.voterId)).toContain(
      fixtures.voterA1.voterId
    );
  });

  test("limit is honoured and capped", async () => {
    const one = await request(app)
      .get("/api/voters/roll?limit=1")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(one.body.data.voters).toHaveLength(1);
    expect(one.body.data.total).toBeGreaterThan(1); // total reflects the real roll size

    const tooBig = await request(app)
      .get("/api/voters/roll?limit=9999")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(tooBig.status).toBe(400);
  });

  test("an admin cannot read a booth roll through this route", async () => {
    const res = await request(app)
      .get("/api/voters/roll")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);
    expect(res.status).toBe(403);
  });

  test("a token that hasn't passed face verification is refused, like /verify", async () => {
    const res = await request(app)
      .get("/api/voters/roll")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`);
    expect(res.status).toBe(401);
  });

  test("unauthenticated is refused", async () => {
    const res = await request(app).get("/api/voters/roll");
    expect(res.status).toBe(401);
  });
});
