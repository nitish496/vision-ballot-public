// FACE_MODE=strict — the real face-verification feature, as opposed to the
// prototype behaviour the demo build ships with.
//
// Set before importing anything from src/, because config/env.ts parses the
// environment once at module load (same reason demoReset.prodOptIn.test.ts
// has its own file).
//
// What "strict" has to guarantee, and what this file pins down:
//   - nothing self-enrolls: an unregistered face is refused, never adopted
//   - no capture at all is a refusal, not a pass on the strength of a demo flag
//   - a voter is matched against the face an administrator enrolled for them
//   - the ID-based eligibility checks still run first, so a face check never
//     becomes a way to sidestep "wrong booth" or "already voted"
process.env.FACE_MODE = "strict";

import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";
import { userRepository } from "../src/repositories/user.repository";
import { signToken } from "../src/utils/jwt";

function verifiedAdminToken(fixtures: Fixtures) {
  return signToken({ userId: fixtures.admin.id, role: "ADMIN",
    constituencyId: fixtures.admin.constituencyId, faceVerified: true });
}

function descriptor(fill: number, jitter = 0): number[] {
  return Array.from({ length: 128 }, (_, i) =>
    fill + (jitter ? (i % 2 === 0 ? jitter : -jitter) : 0)
  );
}

describe("FACE_MODE=strict", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
    fixtures.adminToken = verifiedAdminToken(fixtures);
  });
  afterAll(() => closeTestDb());

  const enrolledFace = descriptor(0.3);
  const sameFaceLater = descriptor(0.3, 0.01); // same person, next capture
  const impostor = descriptor(0.9);

  test('strict camera check hands off to hardware arming without resending biometrics', async () => {
    const auth = { Authorization: `Bearer ${fixtures.officerToken}` };
    const voterId = fixtures.voterA1c.voterId;
    await request(app).post('/api/election/start').set('Authorization', `Bearer ${fixtures.adminToken}`)
      .send({ name: 'Strict hardware test' }).expect(200);
    const before = await request(app).post('/api/voters/verify').set(auth).send({ voterId, useRecentVerification: true });
    expect(before.body.data.reason).toBe('FACE_REQUIRED');
    await request(app).post('/api/evm/arm').set(auth).send({ voterId }).expect(400);
    await request(app).post('/api/enrollment/voter').set('Authorization', `Bearer ${fixtures.adminToken}`)
      .send({ voterId, descriptors: [enrolledFace] }).expect(201);
    const checked = await request(app).post('/api/voters/verify').set(auth).send({ voterId, descriptor: sameFaceLater });
    expect(checked.body.data.eligible).toBe(true);
    const recent = await request(app).post('/api/voters/verify').set(auth).send({ voterId, useRecentVerification: true });
    expect(recent.body.data.eligible).toBe(true);
    await request(app).post('/api/evm/arm').set(auth).send({ voterId }).expect(200);
    await request(app).post('/api/evm/vote').set('X-EVM-Device-Key', process.env.EVM_DEVICE_KEY || 'dev-evm-key-change-me')
      .send({ boothId: fixtures.boothA1.id, buttonIndex: 1 }).expect(201);
    const status = await request(app).get('/api/evm/status').set(auth);
    expect(status.body.data.result.candidateId).toBeUndefined();
    expect(status.body.data.result.voterId).toBe(voterId);
  });

  describe("officer sign-in", () => {
    test("a capture for an officer with no enrollment is REFUSED, and is not silently adopted as their reference", async () => {
      const res = await request(app)
        .post("/api/auth/face-verify")
        .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
        .send({ consent: true, descriptor: enrolledFace });

      expect(res.status).toBe(200);
      expect(res.body.data.verified).toBe(false);
      expect(res.body.data.message).toMatch(/no face is enrolled/i);
      expect(res.body.data.token).toBeUndefined();
      // The critical part: strict mode must NOT have stored that face.
      expect(userRepository.findById(fixtures.officerA1.id)?.faceDescriptor).toBeFalsy();
    });

    test("no capture at all is refused — there is no simulated fallback in strict mode", async () => {
      const res = await request(app)
        .post("/api/auth/face-verify")
        .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
        .send({ consent: true,});

      expect(res.body.data.verified).toBe(false);
      expect(res.body.data.message).toMatch(/live camera check is required/i);
      expect(res.body.data.token).toBeUndefined();
    });

    test("once an admin has enrolled them, the same face verifies and gets a face-verified token", async () => {
      const enroll = await request(app)
        .post("/api/enrollment/officer")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ username: fixtures.officerA1.username, descriptors: [enrolledFace] });
      expect(enroll.status).toBe(201);

      const res = await request(app)
        .post("/api/auth/face-verify")
        .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
        .send({ consent: true, descriptor: sameFaceLater });

      expect(res.body.data.verified).toBe(true);
      expect(res.body.data.token).toBeTruthy();
      // Not an enrollment — it matched an existing reference.
      expect(res.body.data.message).not.toMatch(/enrolled/i);
    });

    test("a different person's face is rejected, and the real enrollment is left intact", async () => {
      const res = await request(app)
        .post("/api/auth/face-verify")
        .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
        .send({ consent: true, descriptor: impostor });

      expect(res.body.data.verified).toBe(false);
      expect(res.body.data.token).toBeUndefined();

      const stored: number[] = JSON.parse(
        userRepository.findById(fixtures.officerA1.id)!.faceDescriptor!
      );
      stored.forEach((v, i) => expect(v).toBeCloseTo(enrolledFace[i], 10));
    });
  });

  describe("voter verification at the booth", () => {
    test("a voter whose enrolled face matches the live capture is eligible", async () => {
      await request(app)
        .post("/api/enrollment/voter")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ voterId: fixtures.voterA1.voterId, descriptors: [enrolledFace] })
        .expect(201);

      const res = await request(app)
        .post("/api/voters/verify")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ voterId: fixtures.voterA1.voterId, descriptor: sameFaceLater });

      expect(res.status).toBe(200);
      expect(res.body.data.eligible).toBe(true);
      expect(res.body.data.faceCheck).toEqual({ checked: true, matched: true });
    });

    test("someone else standing at the camera with a valid voter ID is turned away", async () => {
      const res = await request(app)
        .post("/api/voters/verify")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ voterId: fixtures.voterA1.voterId, descriptor: impostor });

      expect(res.body.data.eligible).toBe(false);
      expect(res.body.data.reason).toBe("FACE_MISMATCH");
      expect(res.body.data.faceCheck).toEqual({ checked: true, matched: false });
      // The precise distance must not come back — it's exactly the feedback
      // an attacker would use to tune a spoof towards a real voter's face.
      expect(JSON.stringify(res.body.data)).not.toMatch(/distance/i);
    });

    test("a voter with no face on record cannot be waved through on ID alone", async () => {
      const res = await request(app)
        .post("/api/voters/verify")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ voterId: fixtures.voterA1b.voterId, descriptor: enrolledFace });

      expect(res.body.data.eligible).toBe(false);
      expect(res.body.data.reason).toBe("FACE_NOT_ENROLLED");
      expect(res.body.data.message).toMatch(/no face on record/i);
    });

    test("omitting the capture entirely is refused in strict mode", async () => {
      const res = await request(app)
        .post("/api/voters/verify")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ voterId: fixtures.voterA1.voterId });

      expect(res.body.data.eligible).toBe(false);
      expect(res.body.data.reason).toBe("FACE_REQUIRED");
      expect(res.body.data.faceCheck).toEqual({ checked: false });
    });

    test("ID-based checks still come first — a matching face cannot get an already-voted voter a second ballot", async () => {
      await request(app)
        .post("/api/enrollment/voter")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ voterId: fixtures.voterAlreadyVoted.voterId, descriptors: [enrolledFace] })
        .expect(201);

      const res = await request(app)
        .post("/api/voters/verify")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ voterId: fixtures.voterAlreadyVoted.voterId, descriptor: enrolledFace });

      expect(res.body.data.eligible).toBe(false);
      expect(res.body.data.reason).toBe("ALREADY_VOTED");
    });

    test("a voter at the wrong booth is still refused for that reason, face or no face", async () => {
      const res = await request(app)
        .post("/api/voters/verify")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ voterId: fixtures.voterA2.voterId, descriptor: enrolledFace });

      expect(res.body.data.eligible).toBe(false);
      expect(res.body.data.reason).toBe("WRONG_BOOTH");
    });
  });
});
