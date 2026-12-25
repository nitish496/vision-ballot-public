import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";
import { userRepository } from "../src/repositories/user.repository";
import { voterRepository } from "../src/repositories/voter.repository";

// Administrator-driven face enrollment from reference photos — the setup step
// that makes real face verification mean something (see
// services/faceEnrollment.service.ts for why self-enrollment isn't enough).
//
// There is no camera in CI, and the backend never sees pixels anyway — the
// browser computes descriptors and posts numbers. So these tests use
// synthetic 128-number descriptors: same base value = "the same face",
// clearly different base = "a different person". That exercises the real
// comparison, averaging and consistency logic end to end.
function descriptor(fill: number, jitter = 0): number[] {
  return Array.from({ length: 128 }, (_, i) =>
    fill + (jitter ? (i % 2 === 0 ? jitter : -jitter) : 0)
  );
}

describe("Face enrollment from reference photos", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  const photo1 = descriptor(0.20);
  const photo2 = descriptor(0.20, 0.01); // same person, different lighting
  const photo3 = descriptor(0.20, 0.02);
  const differentPerson = descriptor(0.95);

  describe("enrolling an officer", () => {
    test("an admin can enroll an officer from several photos, and the stored reference is their average", async () => {
      const res = await request(app)
        .post("/api/enrollment/officer")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ username: fixtures.officerNoFace.username, descriptors: [photo1, photo2, photo3] });

      expect(res.status).toBe(201);
      expect(res.body.data.enrolled).toBe(true);
      expect(res.body.data.photosUsed).toBe(3);
      expect(res.body.data.replacedExisting).toBe(false);
      expect(res.body.data.subject).toMatchObject({ kind: "officer", name: fixtures.officerNoFace.name });

      const storedRaw = userRepository.findById(fixtures.officerNoFace.id)?.faceDescriptor;
      expect(storedRaw).toBeTruthy();
      const stored: number[] = JSON.parse(storedRaw!);
      // Element-wise mean of the three photos.
      const expected = photo1.map((_, i) => (photo1[i] + photo2[i] + photo3[i]) / 3);
      stored.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 10));
    });

    test("re-enrolling the same officer reports that it replaced the old reference", async () => {
      const res = await request(app)
        .post("/api/enrollment/officer")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ username: fixtures.officerNoFace.username, descriptors: [photo1] });

      expect(res.status).toBe(201);
      expect(res.body.data.replacedExisting).toBe(true);
    });

    test("photos of two different people are rejected instead of averaged into a face that is nobody", async () => {
      const res = await request(app)
        .post("/api/enrollment/officer")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ username: fixtures.officerA1.username, descriptors: [photo1, differentPerson] });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_ERROR");
      expect(res.body.message).toMatch(/same person/i);
      // ...and nothing was written.
      expect(userRepository.findById(fixtures.officerA1.id)?.faceDescriptor).toBeFalsy();
    });

    test("an unknown username is a clean 404, not a crash", async () => {
      const res = await request(app)
        .post("/api/enrollment/officer")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ username: "nobody-by-that-name", descriptors: [photo1] });

      expect(res.status).toBe(404);
      expect(res.body.code).toBe("NOT_FOUND");
    });
  });

  describe("enrolling a voter", () => {
    test("an admin can enroll a voter in their own constituency", async () => {
      const res = await request(app)
        .post("/api/enrollment/voter")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ voterId: fixtures.voterA1.voterId, descriptors: [photo1, photo2] });

      expect(res.status).toBe(201);
      expect(res.body.data.subject).toMatchObject({ kind: "voter", label: fixtures.voterA1.voterId });
      expect(voterRepository.findById(fixtures.voterA1.id)?.faceDescriptor).toBeTruthy();
    });

    test("an admin cannot enroll a voter belonging to another constituency", async () => {
      const res = await request(app)
        .post("/api/enrollment/voter")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ voterId: fixtures.voterB1.voterId, descriptors: [photo1] });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe("FORBIDDEN");
      expect(voterRepository.findById(fixtures.voterB1.id)?.faceDescriptor).toBeFalsy();
    });

    test("an unknown voter ID is a clean 404", async () => {
      const res = await request(app)
        .post("/api/enrollment/voter")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ voterId: "NO-SUCH-VOTER", descriptors: [photo1] });

      expect(res.status).toBe(404);
    });
  });

  describe("who is allowed to enroll a face", () => {
    test("a booth officer cannot enroll anyone — not even themselves", async () => {
      const res = await request(app)
        .post("/api/enrollment/officer")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ username: fixtures.officerA1.username, descriptors: [photo1] });

      expect(res.status).toBe(403);
    });

    test("a booth officer cannot enroll a voter either", async () => {
      const res = await request(app)
        .post("/api/enrollment/voter")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ voterId: fixtures.voterA2.voterId, descriptors: [photo1] });

      expect(res.status).toBe(403);
    });

    test("an unauthenticated request is rejected", async () => {
      const res = await request(app)
        .post("/api/enrollment/officer")
        .send({ username: fixtures.officerA1.username, descriptors: [photo1] });

      expect(res.status).toBe(401);
    });
  });

  describe("input validation", () => {
    test("a descriptor of the wrong length is rejected", async () => {
      const res = await request(app)
        .post("/api/enrollment/officer")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ username: fixtures.officerA1.username, descriptors: [[1, 2, 3]] });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_ERROR");
    });

    test("NaN / Infinity in a descriptor is rejected, so a stored reference can never be poisoned", async () => {
      // JSON has no NaN literal, so this is how a real client would smuggle
      // one in — and it must not reach the averaging step: a single NaN makes
      // every later distance NaN, and NaN <= threshold is false, which would
      // lock the person out of their own account permanently.
      const poisoned = descriptor(0.2);
      const res = await request(app)
        .post("/api/enrollment/officer")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({
          username: fixtures.officerA1.username,
          descriptors: [poisoned.map((v, i) => (i === 0 ? null : v))],
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_ERROR");
    });

    test("no photos at all is rejected", async () => {
      const res = await request(app)
        .post("/api/enrollment/officer")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ username: fixtures.officerA1.username, descriptors: [] });

      expect(res.status).toBe(400);
    });

    test("more than 5 photos is rejected", async () => {
      const res = await request(app)
        .post("/api/enrollment/officer")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ username: fixtures.officerA1.username, descriptors: Array(6).fill(photo1) });

      expect(res.status).toBe(400);
    });
  });

  describe("status, test and reset", () => {
    test("status lists who is enrolled and who isn't, and never leaks a descriptor", async () => {
      const res = await request(app)
        .get("/api/enrollment/status")
        .set("Authorization", `Bearer ${fixtures.adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.officers.total).toBeGreaterThan(0);
      expect(res.body.data.voters.total).toBeGreaterThan(0);
      expect(typeof res.body.data.threshold).toBe("number");

      const people = [...res.body.data.officers.people, ...res.body.data.voters.people];
      expect(people.length).toBeGreaterThan(0);
      for (const p of people) {
        expect(typeof p.enrolled).toBe("boolean");
        // Biometric data has no business leaving the server.
        expect(JSON.stringify(p)).not.toMatch(/descriptor/i);
      }

      // Voters are scoped to the admin's own constituency.
      const labels = res.body.data.voters.people.map((v: { label: string }) => v.label);
      expect(labels).toContain(fixtures.voterA1.voterId);
      expect(labels).not.toContain(fixtures.voterB1.voterId);
    });

    test("the dry-run test says whether a capture would match, without issuing a token", async () => {
      const match = await request(app)
        .post("/api/enrollment/test")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ kind: "voter", label: fixtures.voterA1.voterId, descriptor: photo3 });

      expect(match.status).toBe(200);
      expect(match.body.data).toMatchObject({ enrolled: true, matched: true });
      expect(match.body.data.token).toBeUndefined();

      const mismatch = await request(app)
        .post("/api/enrollment/test")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ kind: "voter", label: fixtures.voterA1.voterId, descriptor: differentPerson });

      expect(mismatch.body.data).toMatchObject({ enrolled: true, matched: false });
    });

    test("the dry-run test on someone with no enrollment says so plainly", async () => {
      const res = await request(app)
        .post("/api/enrollment/test")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ kind: "voter", label: fixtures.voterA2.voterId, descriptor: photo1 });

      expect(res.status).toBe(200);
      expect(res.body.data.enrolled).toBe(false);
      expect(res.body.data.message).toMatch(/no face enrolled/i);
    });

    test("reset clears an enrollment so it can be redone", async () => {
      const res = await request(app)
        .post("/api/enrollment/reset")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ kind: "voter", label: fixtures.voterA1.voterId });

      expect(res.status).toBe(200);
      expect(res.body.data.cleared).toBe(true);
      expect(voterRepository.findById(fixtures.voterA1.id)?.faceDescriptor).toBeFalsy();
    });

    test("a booth officer cannot reset anyone's enrollment", async () => {
      const res = await request(app)
        .post("/api/enrollment/reset")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ kind: "officer", label: fixtures.officerA1.username });

      expect(res.status).toBe(403);
    });
  });
});
