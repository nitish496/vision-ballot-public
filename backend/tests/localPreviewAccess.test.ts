process.env.NODE_ENV = "test";
process.env.FACE_MODE = "strict";
process.env.LOCAL_PASSWORD_PREVIEW = "true";

import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures } from "./fixtures";
import { signToken } from "../src/utils/jwt";
import type { UserRow } from "../src/repositories/user.repository";

describe("local password preview remains read-only", () => {
  const app = createApp();
  let officer: UserRow;
  let admin: UserRow;
  let stateOfficer: UserRow;
  const auth = (user: UserRow) => ({
    Authorization: `Bearer ${signToken({ userId: user.id, role: user.role,
      constituencyId: user.constituencyId, boothId: user.boothId,
      districtId: user.districtId, faceVerified: false })}`,
  });

  beforeAll(async () => {
    migrateTestDb();
    const fixtures = await seedBaseFixtures();
    officer = fixtures.officerA1;
    admin = fixtures.admin;
    stateOfficer = fixtures.stateOfficer;
  });
  afterAll(() => closeTestDb());

  test("unverified password session can inspect its role-scoped workspace", async () => {
    const config = await request(app).get("/api/auth/config").expect(200);
    expect(config.body.data.localPasswordPreview).toBe(true);
    await request(app).get("/api/dashboard/booth").set(auth(officer)).expect(200);
    await request(app).get("/api/admin/dashboard").set(auth(officer)).expect(403);
  });

  test("voting, enrollment, and results still require face verification", async () => {
    await request(app).post("/api/votes").set(auth(officer)).send({}).expect(403);
    await request(app).post("/api/election/start").set(auth(admin)).send({}).expect(403);
    await request(app).get("/api/enrollment/status").set(auth(stateOfficer)).expect(401);
    await request(app).get("/api/results").set(auth(stateOfficer)).expect(401);
  });
});
