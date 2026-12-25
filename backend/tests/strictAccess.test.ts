process.env.FACE_MODE = "strict";
process.env.LOCAL_PASSWORD_PREVIEW = "false";

import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";
import { userRepository, type UserRow } from "../src/repositories/user.repository";
import { signToken } from "../src/utils/jwt";
import { faceEnrollmentService } from "../src/services/faceEnrollment.service";

const face = Array(128).fill(0.3);
const otherFace = Array(128).fill(0.8);
function claims(user: UserRow, faceVerified = true) {
  return { userId: user.id, role: user.role, constituencyId: user.constituencyId,
    boothId: user.boothId, districtId: user.districtId, faceVerified };
}

describe("strict protected API and enrollment authority", () => {
  const app = createApp();
  let f: Fixtures;
  let crossOfficer: UserRow;
  const auth = (user: UserRow, verified = true) => ({
    Authorization: `Bearer ${signToken(claims(user, verified))}`,
  });

  beforeAll(async () => {
    migrateTestDb();
    f = await seedBaseFixtures();
    crossOfficer = userRepository.create({ username: `cross-${f.admin.id}`,
      name: "Other constituency officer", passwordHash: f.officerA1.passwordHash,
      role: "BOOTH_OFFICER", constituencyId: f.constituencyB.id, boothId: f.boothB1.id });
    for (const user of [f.admin, f.adminB, f.deoX, f.stateOfficer, crossOfficer]) {
      userRepository.updateFaceDescriptor(user.id, face);
    }
  });
  afterAll(() => closeTestDb());

  test.each(["/api/dashboard/admin", "/api/admin/dashboard", "/api/election/status", "/api/enrollment/status"])(
    "password-only admin cannot GET %s", async (path) => {
      await request(app).get(path).set(auth(f.admin, false)).expect(403);
    });

  test("password-only tokens cannot mutate election or bootstrap enrollment", async () => {
    await request(app).post("/api/election/start").set(auth(f.admin, false))
      .send({ name: "Forbidden election" }).expect(403);
    for (const user of [f.admin, f.stateOfficer]) {
      await request(app).post("/api/enrollment/officer").set(auth(user, false))
        .send({ username: user.username, descriptors: [otherFace] }).expect(403);
      expect(() => faceEnrollmentService.enrollOfficer(claims(user, false), user.username, [otherFace]))
        .toThrow(/face-verified/i);
    }
  });

  test("only the POST face verification route admits password-only sessions", async () => {
    for (const path of ["/api/auth/face-verify", "/api/auth/face-verify/?next=/api/dashboard/admin"]) {
      const res = await request(app).post(path).set(auth(f.admin, false)).send({ consent: true, descriptor: face }).expect(200);
      expect(res.body.data.verified).toBe(true);
      expect(res.body.data.token).toBeTruthy();
    }
    await request(app).get("/api/election/status?path=/api/auth/face-verify")
      .set(auth(f.admin, false)).expect(403);
  });

  test.each(["self", "peer", "district", "state", "cross constituency"])(
    "station admin cannot overwrite, reset or test %s reference", async (kind) => {
      const target = ({ self: f.admin, peer: f.adminB, district: f.deoX,
        state: f.stateOfficer, "cross constituency": crossOfficer })[kind]!;
      const before = userRepository.findById(target.id)!.faceDescriptor;
      await request(app).post("/api/enrollment/officer").set(auth(f.admin))
        .send({ username: target.username, descriptors: [otherFace] }).expect(403);
      await request(app).post("/api/enrollment/reset").set(auth(f.admin))
        .send({ kind: "officer", label: target.username }).expect(403);
      const tested = await request(app).post("/api/enrollment/test").set(auth(f.admin))
        .send({ kind: "officer", label: target.username, descriptor: otherFace }).expect(403);
      expect(tested.body.data).toBeUndefined();
      expect(userRepository.findById(target.id)!.faceDescriptor).toBe(before);
    });

  test("station status exposes only booth officers in its constituency", async () => {
    const res = await request(app).get("/api/enrollment/status").set(auth(f.admin)).expect(200);
    expect(res.body.data.officers.people.map((p: { label: string }) => p.label).sort())
      .toEqual([f.officerA1.username, f.officerNoFace.username].sort());
    await request(app).post("/api/enrollment/officer").set(auth(f.admin))
      .send({ username: f.officerA1.username, descriptors: [face] }).expect(201);
  });

  test("verified state can manage every officer role across constituencies", async () => {
    for (const target of [f.admin, f.adminB, f.deoX, f.stateOfficer, crossOfficer]) {
      await request(app).post("/api/enrollment/officer").set(auth(f.stateOfficer))
        .send({ username: target.username, descriptors: [face] }).expect(201);
      const res = await request(app).post("/api/enrollment/test").set(auth(f.stateOfficer))
        .send({ kind: "officer", label: target.username, descriptor: face }).expect(200);
      expect(res.body.data.matched).toBe(true);
      await request(app).post("/api/enrollment/reset").set(auth(f.stateOfficer))
        .send({ kind: "officer", label: target.username }).expect(200);
    }
    const status = await request(app).get("/api/enrollment/status").set(auth(f.stateOfficer)).expect(200);
    expect(status.body.data.officers.total).toBe(userRepository.listAll().length);
  });

  test("district and booth officers cannot administer enrollment even when verified", async () => {
    for (const user of [f.deoX, f.officerA1]) {
      await request(app).get("/api/enrollment/status").set(auth(user)).expect(403);
      expect(() => faceEnrollmentService.status(claims(user))).toThrow(/administrative/i);
    }
  });

  test("cross constituency voter references remain protected", async () => {
    await request(app).post("/api/enrollment/voter").set(auth(f.admin))
      .send({ voterId: f.voterB1.voterId, descriptors: [face] }).expect(403);
    for (const action of ["reset", "test"]) {
      await request(app).post(`/api/enrollment/${action}`).set(auth(f.admin))
        .send({ kind: "voter", label: f.voterB1.voterId, descriptor: face }).expect(403);
    }
  });
});
