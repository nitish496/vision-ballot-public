import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";
import { rawSqlite } from '../src/db/client';

// The hardware EVM path: officer "arms" the booth for a voter (POST
// /api/evm/arm), then a physical button press — simulated here as a plain
// HTTP call with the device key, exactly what the ESP32 firmware will
// send — records the vote for whichever candidate that button is wired to
// (POST /api/evm/vote). No JWT on that second call: see
// middleware/deviceAuth.middleware.ts.
describe("Hardware EVM voting", () => {
  const app = createApp();
  let fixtures: Fixtures;
  const deviceKey = process.env.EVM_DEVICE_KEY || "dev-evm-key-change-me";

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();

    await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({ name: "EVM Test Election" });
  });
  afterAll(() => closeTestDb());

  test("arming returns the button-to-candidate mapping for this election", async () => {
    const res = await request(app)
      .post("/api/evm/arm")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA1.voterId });

    expect(res.status).toBe(200);
    expect(res.body.data.armed).toBe(true);
    expect(res.body.data.expiresAt).toBeGreaterThan(Date.now());
    expect(res.body.data.buttons.length).toBe(2); // candidate1, candidate2 from fixtures
    expect(res.body.data.buttons[0].index).toBe(1);
    expect(res.body.data.buttons.map((b: { candidateId: string }) => b.candidateId)).toEqual([
      fixtures.candidate1.id,
      fixtures.candidate2.id,
    ]);

    await request(app)
      .post("/api/evm/cancel")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
  });

  test("a stale display token cannot vote in a newly armed session", async () => {
    const arm = () => request(app).post('/api/evm/arm').set('Authorization', `Bearer ${fixtures.officerToken}`).send({ voterId: fixtures.voterA1.voterId });
    const display = () => request(app).get('/api/evm/display-ballot').query({ boothId: fixtures.boothA1.id }).set('X-EVM-Device-Key', deviceKey);
    expect((await arm()).status).toBe(200);
    const first = await display();
    expect(first.status).toBe(200);
    const token = first.text.split('\n')[0].split('|')[1];
    expect(first.text).not.toContain(fixtures.voterA1.voterId);
    await request(app).post('/api/evm/cancel').set('Authorization', `Bearer ${fixtures.officerToken}`);
    expect((await arm()).status).toBe(200);
    const second = await display();
    expect(second.text.split('\n')[0]).not.toBe(first.text.split('\n')[0]);
    const stale = await request(app).post('/api/evm/vote').set('X-EVM-Device-Key', deviceKey).send({ boothId: fixtures.boothA1.id, buttonIndex: 1, displayToken: token });
    expect(stale.status).toBe(409);
    expect((await display()).text.split('\n')[0]).toBe(second.text.split('\n')[0]);
    await request(app).post('/api/evm/cancel').set('Authorization', `Bearer ${fixtures.officerToken}`);
  });

  test("a real physical button press (device key, no JWT) records the vote for the wired candidate", async () => {
    const arm = await request(app)
      .post("/api/evm/arm")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA1b.voterId });
    expect(arm.status).toBe(200);

    const ballot = await request(app).get('/api/evm/display-ballot').query({ boothId: fixtures.boothA1.id }).set('X-EVM-Device-Key', deviceKey);
    const displayToken = ballot.text.split('\n')[0].split('|')[1];
    expect(ballot.text.split('\n').slice(1, 3).map(line => line.split('|')[2])).toEqual([fixtures.candidate1.name, fixtures.candidate2.name]);

    const press = await request(app)
      .post("/api/evm/vote")
      .set("X-EVM-Device-Key", deviceKey)
      .send({ boothId: fixtures.boothA1.id, buttonIndex: 2, displayToken });

    expect(press.status).toBe(201);
    expect(press.body.data.success).toBe(true);
    // Verify the mapping internally without disclosing it in the officer receipt.
    const stored = rawSqlite.prepare('SELECT candidate_id FROM votes WHERE voter_id = ?')
      .get(fixtures.voterA1b.id) as { candidate_id: string };
    expect(stored.candidate_id).toBe(fixtures.candidate2.id);

    // The officer receives a receipt, not the voter's candidate choice.
    const status = await request(app)
      .get("/api/evm/status")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(status.body.data.armed).toBe(false);
    expect(status.body.data.result.candidateId).toBeUndefined();
    expect(status.body.data.result.voterId).toBe(fixtures.voterA1b.voterId);

    const verify = await request(app)
      .post("/api/voters/verify")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA1b.voterId });
    expect(verify.body.data.reason).toBe("ALREADY_VOTED");
  });

  test("a result survives repeat status polls so a lost response cannot steal it", async () => {
    const status = await request(app)
      .get("/api/evm/status")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(status.body.data.result.voterId).toBe(fixtures.voterA1b.voterId);
  });

  test("a wrong or missing device key is rejected", async () => {
    const wrongKey = await request(app)
      .post("/api/evm/vote")
      .set("X-EVM-Device-Key", "not-the-real-key")
      .send({ boothId: fixtures.boothA1.id, buttonIndex: 1 });
    expect(wrongKey.status).toBe(401);

    const noKey = await request(app)
      .post("/api/evm/vote")
      .send({ boothId: fixtures.boothA1.id, buttonIndex: 1 });
    expect(noKey.status).toBe(401);
  });

  test("a button press with no armed session is rejected as a conflict, not a vote", async () => {
    const res = await request(app)
      .post("/api/evm/vote")
      .set("X-EVM-Device-Key", deviceKey)
      .send({ boothId: fixtures.boothA1.id, buttonIndex: 1 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("CONFLICT");
  });

  test("a button index outside the candidate range is rejected, and doesn't consume the session", async () => {
    await request(app)
      .post("/api/evm/arm")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA1c.voterId });
    // fixtures only has 2 candidates -> button 3/4 are unwired for this election

    const wrongButton = await request(app)
      .post("/api/evm/vote")
      .set("X-EVM-Device-Key", deviceKey)
      .send({ boothId: fixtures.boothA1.id, buttonIndex: 3 });
    expect(wrongButton.status).toBe(400);

    // A legitimate press for button 1 still works — proves the invalid
    // attempt above left the arming intact rather than consuming it.
    const goodButton = await request(app)
      .post("/api/evm/vote")
      .set("X-EVM-Device-Key", deviceKey)
      .send({ boothId: fixtures.boothA1.id, buttonIndex: 1 });
    expect(goodButton.status).toBe(201);
  });

  test("the session is single-use: a second press right after a recorded vote is rejected", async () => {
    await request(app)
      .post("/api/evm/arm")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA1d.voterId });

    const firstPress = await request(app)
      .post("/api/evm/vote")
      .set("X-EVM-Device-Key", deviceKey)
      .send({ boothId: fixtures.boothA1.id, buttonIndex: 1 });
    expect(firstPress.status).toBe(201);

    const secondPress = await request(app)
      .post("/api/evm/vote")
      .set("X-EVM-Device-Key", deviceKey)
      .send({ boothId: fixtures.boothA1.id, buttonIndex: 2 });
    expect(secondPress.status).toBe(409);
  });

  test("arming fails cleanly when the voter is not eligible (wrong booth)", async () => {
    const res = await request(app)
      .post("/api/evm/arm")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA2.voterId }); // different booth than officerA1
    expect(res.status).toBe(400);
  });

  test("arming requires face verification, same as the on-screen ballot", async () => {
    const res = await request(app)
      .post("/api/evm/arm")
      .set("Authorization", `Bearer ${fixtures.officerUnverifiedToken}`)
      .send({ voterId: fixtures.voterA1.voterId });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("FACE_VERIFICATION_FAILED");
  });

  test("an ADMIN cannot arm or press the EVM", async () => {
    const arm = await request(app)
      .post("/api/evm/arm")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({ voterId: fixtures.voterA1.voterId });
    expect(arm.status).toBe(403);
  });

  test("cancel disarms a session, and is safe to call with nothing armed", async () => {
    await request(app)
      .post("/api/evm/arm")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterUnregistered.voterId }); // fails eligibility, nothing armed either way

    const cancel = await request(app)
      .post("/api/evm/cancel")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.armed).toBe(false);

    const status = await request(app)
      .get("/api/evm/status")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(status.body.data.armed).toBe(false);
  });

  test("a heartbeat confirms device credentials and booth without arming a voter", async () => {
    const heartbeat = await request(app).post("/api/evm/heartbeat")
      .set("X-EVM-Device-Key", deviceKey).send({ boothId: fixtures.boothA1.id });
    expect(heartbeat.status).toBe(200);
    expect(heartbeat.body.data).toEqual({ connected: true, boothId: fixtures.boothA1.id });
    const status = await request(app).get("/api/evm/status")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(status.body.data.armed).toBe(false);
    expect(status.body.data.device.connected).toBe(true);
  });

  test("heartbeat rejects wrong keys, invalid UUIDs, and stale booth IDs", async () => {
    for (const [key, boothId, expected] of [
      ["wrong-device-key", fixtures.boothA1.id, 401],
      [deviceKey, "wrong-booth-😀", 400],
      [deviceKey, "00000000-0000-4000-8000-000000000000", 404],
    ] as const) {
      const res = await request(app).post("/api/evm/heartbeat")
        .set("X-EVM-Device-Key", key).send({ boothId });
      expect(res.status).toBe(expected);
    }
    const vote = await request(app).post("/api/evm/vote")
      .set("X-EVM-Device-Key", deviceKey)
      .send({ boothId: "00000000-0000-4000-8000-000000000000", buttonIndex: 1 });
    expect(vote.status).toBe(404);
  });

  test("another arm cannot silently replace the voter awaiting a button press", async () => {
    const arm = await request(app).post("/api/evm/arm")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA1.voterId });
    expect(arm.status).toBe(200);
    const second = await request(app).post("/api/evm/arm")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ voterId: fixtures.voterA1.voterId });
    expect(second.status).toBe(409);
    const status = await request(app).get("/api/evm/status")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
    expect(status.body.data.voterId).toBe(fixtures.voterA1.voterId);
    expect(status.body.data.result).toBeNull(); // next arm clears old results
    await request(app).post("/api/evm/cancel")
      .set("Authorization", `Bearer ${fixtures.officerToken}`);
  });
});
