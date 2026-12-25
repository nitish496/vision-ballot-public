import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";
import { userRepository } from "../src/repositories/user.repository";

// Real, camera-based face matching (see faceVerification.service.ts) —
// runs alongside the older simulated check, only when the frontend sends
// a `descriptor` (the 128-float output of face-api.js run against a live
// camera frame in the browser). No real camera exists in CI, so these
// tests use synthetic 128-number arrays standing in for "the same face"
// vs. "a different face" — the backend only ever sees numbers, never
// pixels, so this exercises the real comparison logic end to end.
function descriptor(fill: number, jitter = 0): number[] {
  return Array.from({ length: 128 }, (_, i) => fill + (jitter ? (i % 2 === 0 ? jitter : -jitter) : 0));
}

describe("Real camera-based face recognition", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  const faceA = descriptor(0.1);
  const faceASimilar = descriptor(0.1, 0.001); // tiny per-capture noise, same person
  const faceB = descriptor(0.9); // a different person

  test("the first-ever capture for an officer enrolls it as their reference, and verifies", async () => {
    const res = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({ consent: true, descriptor: faceA });

    expect(res.status).toBe(200);
    expect(res.body.data.verified).toBe(true);
    expect(res.body.data.message).toMatch(/enrolled/i);
    expect(res.body.data.token).toBeTruthy();

    const stored = userRepository.findById(fixtures.officerA1.id)?.faceDescriptor;
    expect(JSON.parse(stored!)).toEqual(faceA);
  });

  test("a later capture of the same face (with normal small noise) matches the enrolled reference", async () => {
    const res = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({ consent: true, descriptor: faceASimilar });

    expect(res.body.data.verified).toBe(true);
    expect(res.body.data.message).not.toMatch(/enrolled/i);
  });

  test("a capture of a visibly different face is rejected, and the enrollment is untouched", async () => {
    const res = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({ consent: true, descriptor: faceB });

    expect(res.body.data.verified).toBe(false);
    expect(res.body.data.message).toMatch(/didn't match/i);
    expect(res.body.data.token).toBeUndefined();

    const stored = userRepository.findById(fixtures.officerA1.id)?.faceDescriptor;
    expect(JSON.parse(stored!)).toEqual(faceA);
  });

  test("attempt: FORCE_FAIL still fails a real capture, without touching the enrollment", async () => {
    const res = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({ consent: true, descriptor: faceASimilar, attempt: "FORCE_FAIL" });

    expect(res.body.data.verified).toBe(false);

    const stored = userRepository.findById(fixtures.officerA1.id)?.faceDescriptor;
    expect(JSON.parse(stored!)).toEqual(faceA);
  });

  test("attempt: RESET_FACE clears the enrollment so the next capture re-enrolls", async () => {
    const resetRes = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({ consent: true, attempt: "RESET_FACE" });

    expect(resetRes.body.data.verified).toBe(false);
    expect(resetRes.body.data.message).toMatch(/cleared/i);
    expect(userRepository.findById(fixtures.officerA1.id)?.faceDescriptor).toBeNull();

    const reenrollRes = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({ consent: true, descriptor: faceB });

    expect(reenrollRes.body.data.verified).toBe(true);
    expect(reenrollRes.body.data.message).toMatch(/enrolled/i);
    const stored = userRepository.findById(fixtures.officerA1.id)?.faceDescriptor;
    expect(JSON.parse(stored!)).toEqual(faceB);
  });

  test("a descriptor of the wrong length is rejected as a validation error", async () => {
    const res = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({ consent: true, descriptor: [1, 2, 3] });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  test("omitting descriptor entirely still runs the old simulated (no-camera) path unchanged", async () => {
    const res = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({ consent: true,});

    // officerA1 has a faceReferenceImage in fixtures, so the simulated path
    // verifies — this only regresses if the descriptor branch accidentally
    // became the only path.
    expect(res.body.data.verified).toBe(true);
    expect(res.body.data.message).toBe("Face verification successful.");
  });
});
