import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";

describe("Authorization", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  test("Admin-only endpoint rejects a Booth Officer with 403", async () => {
    const res = await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({});

    expect(res.status).toBe(403);
    expect(res.body.code).toBe("FORBIDDEN");
  });

  test("a protected endpoint rejects a request with no token at all", async () => {
    const res = await request(app).get("/api/dashboard/admin");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });

  test("a garbage/expired-looking token is rejected, not crashed on", async () => {
    const res = await request(app)
      .get("/api/dashboard/admin")
      .set("Authorization", "Bearer not.a.real.jwt");
    expect(res.status).toBe(401);
  });

  test("Booth Officer cannot access another booth's data via the booth dashboard", async () => {
    // officerNoFace is assigned to boothA2 — their own dashboard call must
    // only ever return boothA2 data, which we verify indirectly: it must
    // succeed and be scoped, never throw or return someone else's booth.
    const res = await request(app)
      .get("/api/dashboard/booth")
      .set("Authorization", `Bearer ${fixtures.officerNoFaceToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.booth.id).toBe(fixtures.boothA2.id);
  });
});
