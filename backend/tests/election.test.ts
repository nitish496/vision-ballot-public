import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";
import { voterRepository } from "../src/repositories/voter.repository";

describe("Election lifecycle", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  test("starting an election moves it from NOT_STARTED to IN_PROGRESS", async () => {
    const res = await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({ name: "Test Election" });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("IN_PROGRESS");
    expect(res.body.data.startTime).toBeTruthy();
  });

  test("starting an already-started election is an invalid transition", async () => {
    const res = await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.code).toBe("INVALID_ELECTION_STATE");
  });

  test("closing an in-progress election moves it to CLOSED", async () => {
    const res = await request(app)
      .post("/api/election/close")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("CLOSED");
    expect(res.body.data.closeTime).toBeTruthy();
  });

  test("closing an already-closed election is rejected, never reopens it", async () => {
    const res = await request(app)
      .post("/api/election/close")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);

    expect(res.status).toBe(409);
    expect(res.body.code).toBe("INVALID_ELECTION_STATE");
  });

  test("voting after closure is rejected", async () => {
    const res = await request(app)
      .post("/api/votes")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({
        electionId: (
          await request(app).get("/api/election/status").set("Authorization", `Bearer ${fixtures.adminToken}`)
        ).body.data.id,
        voterId: fixtures.voterA1.voterId,
        candidateId: fixtures.candidate1.id,
      });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe("INVALID_ELECTION_STATE");
  });

  test("only the State Administrative Officer can start a fresh round after closure", async () => {
    const before = await request(app)
      .get("/api/election/status")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);
    voterRepository.markVoted(fixtures.voterA1.id);

    const stationAdminRestart = await request(app)
      .post("/api/election/start")
      .set("Authorization", `Bearer ${fixtures.adminToken}`)
      .send({ name: "Next Round" });
    expect(stationAdminRestart.status).toBe(409);
    expect(stationAdminRestart.body.code).toBe("INVALID_ELECTION_STATE");

    const restarted = await request(app)
      .post("/api/election/control/start")
      .set("Authorization", `Bearer ${fixtures.stateOfficerToken}`)
      .send({ constituencyId: fixtures.constituencyA.id, name: "Next Round" });

    expect(restarted.status).toBe(200);
    expect(restarted.body.data.status).toBe("IN_PROGRESS");
    expect(restarted.body.data.id).not.toBe(before.body.data.id);
    expect(voterRepository.findById(fixtures.voterA1.id)?.hasVoted).toBe(false);
  });

  test("district and state officers can stop elections within their scope", async () => {
    const controlStart = await request(app)
      .post("/api/election/control/start")
      .set("Authorization", `Bearer ${fixtures.stateOfficerToken}`)
      .send({ constituencyId: fixtures.constituencyB.id, name: "District B Election" });
    expect(controlStart.status).toBe(200);

    const forbidden = await request(app)
      .post("/api/election/control/stop")
      .set("Authorization", `Bearer ${fixtures.deoYToken}`)
      .send({ electionId: controlStart.body.data.id });
    expect(forbidden.status).toBe(403);

    const stopped = await request(app)
      .post("/api/election/control/stop")
      .set("Authorization", `Bearer ${fixtures.deoXToken}`)
      .send({ electionId: controlStart.body.data.id });
    expect(stopped.status).toBe(200);
    expect(stopped.body.data.status).toBe("CLOSED");
  });

  test("district control list is district scoped and station admins cannot use it", async () => {
    const districtList = await request(app)
      .get("/api/election/control")
      .set("Authorization", `Bearer ${fixtures.deoXToken}`);
    expect(districtList.status).toBe(200);
    const listedIds = districtList.body.data.constituencies.map((item: { id: string }) => item.id);
    expect(listedIds).toContain(fixtures.constituencyA.id);
    expect(listedIds).toContain(fixtures.constituencyB.id);

    const otherDistrictList = await request(app)
      .get("/api/election/control")
      .set("Authorization", `Bearer ${fixtures.deoYToken}`);
    expect(otherDistrictList.status).toBe(200);
    expect(otherDistrictList.body.data.constituencies).toHaveLength(0);

    const stateList = await request(app)
      .get("/api/election/control")
      .set("Authorization", `Bearer ${fixtures.stateOfficerToken}`);
    expect(stateList.status).toBe(200);
    expect(stateList.body.data.constituencies.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining([fixtures.constituencyA.id, fixtures.constituencyB.id])
    );

    const adminList = await request(app)
      .get("/api/election/control")
      .set("Authorization", `Bearer ${fixtures.adminToken}`);
    expect(adminList.status).toBe(403);
  });
});
