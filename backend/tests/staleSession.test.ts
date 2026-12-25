import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";
import { signToken } from "../src/utils/jwt";
import { rawSqlite } from '../src/db/client';

// A validly-signed token whose rows are gone must be a clean 401 on EVERY
// authenticated route, not a foreign-key 500 somewhere deep in a service.
//
// This is the single most likely thing to go wrong during a live demo. The
// free hosting tier has no persistent disk, so the database is wiped and
// re-seeded on every restart and every idle spin-down, and re-seeding hands
// out new ids. A browser tab left open across a nap is holding a token that
// points at rows which no longer exist — and a 500 "Something went wrong"
// gives the operator no way to recover, whereas a 401 makes the frontend
// drop the dead session and send them back to sign in.
describe("a stale but validly-signed session", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  test('a signed admin token loses access immediately after its account role changes', async () => {
    rawSqlite.prepare('UPDATE users SET role = ? WHERE id = ?').run('BOOTH_OFFICER', fixtures.admin.id);
    try {
      const result = await request(app).get('/api/dashboard/admin').set('Authorization', `Bearer ${fixtures.adminToken}`);
      expect(result.status).toBe(401);
      expect(result.body.message).toMatch(/permissions.*changed/i);
    } finally {
      rawSqlite.prepare('UPDATE users SET role = ? WHERE id = ?').run('ADMIN', fixtures.admin.id);
    }
  });

  test('an officer token cannot retain access to the old booth after reassignment', async () => {
    rawSqlite.prepare('UPDATE users SET booth_id = ? WHERE id = ?').run(fixtures.boothA2.id, fixtures.officerA1.id);
    try {
      const result = await request(app).get('/api/dashboard/booth').set('Authorization', `Bearer ${fixtures.officerToken}`);
      expect(result.status).toBe(401);
    } finally {
      rawSqlite.prepare('UPDATE users SET booth_id = ? WHERE id = ?').run(fixtures.boothA1.id, fixtures.officerA1.id);
    }
  });

  const ghostAdmin = () =>
    signToken({ userId: "ghost-user", role: "ADMIN", constituencyId: "ghost-constituency" });
  const ghostOfficer = () =>
    signToken({
      userId: "ghost-user",
      role: "BOOTH_OFFICER",
      constituencyId: "ghost-constituency",
      boothId: "ghost-booth",
      faceVerified: true,
    });
  const ghostDeo = () =>
    signToken({
      userId: "ghost-user",
      role: "DISTRICT_ELECTION_OFFICER",
      constituencyId: "ghost-constituency",
      districtId: "ghost-district",
    });

  // Every one of these used to be reachable with a stale token; the election
  // ones in particular are what an admin presses first after the backend has
  // been asleep, which is exactly when the token is stale.
  const CALLS: Array<[string, () => request.Test]> = [
    ["POST /api/election/start", () => request(app).post("/api/election/start").set("Authorization", `Bearer ${ghostAdmin()}`)],
    ["POST /api/election/close", () => request(app).post("/api/election/close").set("Authorization", `Bearer ${ghostAdmin()}`)],
    ["GET  /api/election/status", () => request(app).get("/api/election/status").set("Authorization", `Bearer ${ghostAdmin()}`)],
    ["GET  /api/dashboard/admin", () => request(app).get("/api/dashboard/admin").set("Authorization", `Bearer ${ghostAdmin()}`)],
    ["GET  /api/dashboard/booth", () => request(app).get("/api/dashboard/booth").set("Authorization", `Bearer ${ghostOfficer()}`)],
    ["POST /api/voters/verify", () => request(app).post("/api/voters/verify").set("Authorization", `Bearer ${ghostOfficer()}`).send({ voterId: "ANY" })],
    ["GET  /api/candidates", () => request(app).get("/api/candidates").set("Authorization", `Bearer ${ghostOfficer()}`)],
    ["GET  /api/queries", () => request(app).get("/api/queries").set("Authorization", `Bearer ${ghostDeo()}`)],
    ["POST /api/queries", () => request(app).post("/api/queries").set("Authorization", `Bearer ${ghostOfficer()}`).send({ issue: "x", description: "y" })],
    ["GET  /api/results", () => request(app).get("/api/results").set("Authorization", `Bearer ${ghostAdmin()}`)],
    ["GET  /api/enrollment/status", () => request(app).get("/api/enrollment/status").set("Authorization", `Bearer ${ghostAdmin()}`)],
  ];

  test.each(CALLS)("%s returns 401, never a 500", async (_label, call) => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
    // The message has to tell the operator what to actually do.
    expect(res.body.message).toMatch(/sign in again|log in again/i);
  });

  test("the message names what went missing, so a dev can tell a wipe from a bad token", async () => {
    const res = await request(app)
      .get("/api/dashboard/booth")
      .set("Authorization", `Bearer ${ghostOfficer()}`);
    expect(res.body.message).toMatch(/no longer exists/i);
  });

  test("a real, current session is unaffected by the new checks", async () => {
    const res = await request(app)
      .get("/api/dashboard/admin")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);
    expect(res.status).toBe(200);
  });

  test("a session whose account exists but whose booth was deleted is also a 401", async () => {
    // Half-stale: the user row survived, the booth it pointed at didn't.
    const halfStale = signToken({
      userId: fixtures.officerA1.id,
      role: "BOOTH_OFFICER",
      constituencyId: fixtures.constituencyA.id,
      boothId: "booth-that-was-deleted",
      faceVerified: true,
    });
    const res = await request(app)
      .get("/api/dashboard/booth")
      .set("Authorization", `Bearer ${halfStale}`);
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/polling booth that no longer exists/i);
  });
});
