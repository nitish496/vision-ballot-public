import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";
import { signToken, verifyToken } from "../src/utils/jwt";

// Enforces the flow the spec's own diagram implies: Login -> Face
// Verification -> ... -> Verify Voter -> ... -> Record Vote. Previously the
// backend only supported success/failure *states* for face verification
// without anything requiring it to have happened before voting — an
// officer could skip straight from login to casting votes. This is now a
// real gate, checked via a claim on the JWT that only face-verify itself
// can set.
describe("Face verification gate", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();

    await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({ name: "Gate Test Election" });
  });
  afterAll(() => closeTestDb());

  test("a freshly-logged-in token (no face-verify yet) cannot verify a voter", async () => {
    const res = await request(app)
      .post("/api/voters/verify")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({ voterId: fixtures.voterA1.voterId });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("FACE_VERIFICATION_FAILED");
  });

  test("a freshly-logged-in token cannot cast a vote either", async () => {
    const status = await request(app)
      .get("/api/election/status")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);

    const res = await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({
        electionId: status.body.data.id,
        voterId: fixtures.voterA1.voterId,
        candidateId: fixtures.candidate1.id,
      });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("FACE_VERIFICATION_FAILED");
  });

  test("calling face-verify returns a new token, and THAT token unlocks voter verification", async () => {
    const verifyRes = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({ consent: true });

    expect(verifyRes.body.data.verified).toBe(true);
    const upgradedToken = verifyRes.body.data.token;
    expect(upgradedToken).toBeTruthy();
    expect(upgradedToken).not.toBe(fixtures.officerUnverifiedToken);

    const voterCheck = await request(app)
      .post("/api/voters/verify")
      .set("Authorization", `Bearer ${upgradedToken}`)
      .send({ voterId: fixtures.voterA1.voterId });

    expect(voterCheck.status).toBe(200);
    expect(voterCheck.body.data.eligible).toBe(true);
  });

  test("the upgraded token keeps a District Election Officer's districtId (regression: this used to get dropped)", async () => {
    const verifyRes = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.deoXToken}`)
      .send({ consent: true });

    expect(verifyRes.body.data.verified).toBe(true);
    const upgradedToken = verifyRes.body.data.token;
    expect(upgradedToken).toBeTruthy();

    const decoded = verifyToken(upgradedToken);
    expect(decoded?.districtId).toBe(fixtures.districtX.id);
    expect(decoded?.faceVerified).toBe(true);
  });

  test("a user with no face reference on file never gets an upgraded token, so stays gated", async () => {
    const verifyRes = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${signTokenFor(fixtures)}`)
      .send({ consent: true });

    expect(verifyRes.body.data.verified).toBe(false);
    expect(verifyRes.body.data.token).toBeUndefined();
  });

  test("consented local face-presence check unlocks the signed-in account without enrolling or uploading a face", async () => {
    const verifyRes = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${signTokenFor(fixtures)}`)
      .send({ consent: true, presenceDetected: true });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verified).toBe(true);
    expect(verifyRes.body.data.message).toContain("not identity verification");
    expect(verifyToken(verifyRes.body.data.token)?.faceVerified).toBe(true);
  });

  test("face-presence login is refused if camera consent is absent", async () => {
    const verifyRes = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${signTokenFor(fixtures)}`)
      .send({ presenceDetected: true });

    expect(verifyRes.status).toBe(400);
  });
});

// Small local helper: sign a fresh, unverified token for the no-face officer.
function signTokenFor(fixtures: Fixtures) {
  return signToken({
    userId: fixtures.officerNoFace.id,
    role: "BOOTH_OFFICER",
    constituencyId: fixtures.constituencyA.id,
    boothId: fixtures.boothA2.id,
  });
}
