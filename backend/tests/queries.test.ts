import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";

describe("Queries — 4-level escalation hierarchy", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  function timeline(id: string, token: string) {
    return request(app).get(`/api/queries/${id}`).set("Authorization", `Bearer ${token}`);
  }

  describe("full chain: raise at Level 4 -> forward 3 -> 2 -> 1 -> escalate to Technical Team", () => {
    let queryId: string;

    test("a Booth Officer (Level 4) raises a query, addressed to Level 3", async () => {
      const res = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ issue: "Ballot jam", description: "The demo ballot slot is jammed." });

      expect(res.status).toBe(201);
      expect(res.body.data.originLevel).toBe(4);
      expect(res.body.data.addressedToLevel).toBe(3);
      expect(res.body.data.status).toBe("OPEN");
      expect(res.body.data.constituencyId).toBe(fixtures.constituencyA.id);
      queryId = res.body.data.id;

      const tl = await timeline(queryId, fixtures.officerToken);
      expect(tl.status).toBe(200);
      expect(tl.body.data.events).toHaveLength(1);
      expect(tl.body.data.events[0].type).toBe("RAISED");

      const inbox = await request(app)
        .get("/api/queries")
        .set("Authorization", `Bearer ${fixtures.adminToken}`);
      expect(inbox.status).toBe(200);
      expect(inbox.body.data.some((query: any) => query.id === queryId && query.addressedToLevel === 3)).toBe(true);
    });

    test("Level 4 cannot forward or resolve their own query", async () => {
      const forward = await request(app)
        .post(`/api/queries/${queryId}/forward`)
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({});
      expect(forward.status).toBe(403);

      const resolve = await request(app)
        .post(`/api/queries/${queryId}/resolve`)
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ resolutionNote: "Trying to resolve my own query." });
      expect(resolve.status).toBe(403);
    });

    test("the query is not addressed to Level 2 yet, so the DEO cannot act on it", async () => {
      const res = await request(app)
        .post(`/api/queries/${queryId}/forward`)
        .set("Authorization", `Bearer ${fixtures.deoXToken}`)
        .send({});
      expect(res.status).toBe(403);
    });

    test("the constituency admin (Level 3) forwards it to Level 2", async () => {
      const res = await request(app)
        .post(`/api/queries/${queryId}/forward`)
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ note: "Escalating — needs district-level hardware replacement." });

      expect(res.status).toBe(200);
      expect(res.body.data.addressedToLevel).toBe(2);
      expect(res.body.data.status).toBe("OPEN");

      const tl = await timeline(queryId, fixtures.adminToken);
      expect(tl.body.data.events.map((e: any) => e.type)).toEqual(["RAISED", "FORWARDED"]);
      const fwd = tl.body.data.events[1];
      expect(fwd.fromLevel).toBe(3);
      expect(fwd.toLevel).toBe(2);
      expect(fwd.note).toContain("district-level hardware");
    });

    test("a different constituency's admin cannot forward it a second time (already moved on)", async () => {
      const res = await request(app)
        .post(`/api/queries/${queryId}/forward`)
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({});
      expect(res.status).toBe(403); // no longer addressed to Level 3
    });

    test("a DEO of a different district cannot act on it", async () => {
      const res = await request(app)
        .post(`/api/queries/${queryId}/forward`)
        .set("Authorization", `Bearer ${fixtures.deoYToken}`)
        .send({});
      expect(res.status).toBe(403);
    });

    test("the DEO of the right district (Level 2) forwards it to Level 1", async () => {
      const res = await request(app)
        .post(`/api/queries/${queryId}/forward`)
        .set("Authorization", `Bearer ${fixtures.deoXToken}`)
        .send({ note: "District has no spare part either — state office needs to weigh in." });

      expect(res.status).toBe(200);
      expect(res.body.data.addressedToLevel).toBe(1);
      expect(res.body.data.status).toBe("OPEN");
    });

    test("the state officer (Level 1) escalates it to the Technical Team", async () => {
      const res = await request(app)
        .post(`/api/queries/${queryId}/forward`)
        .set("Authorization", `Bearer ${fixtures.stateOfficerToken}`)
        .send({ note: "Beyond what state-level ops can fix — needs Technical Team." });

      expect(res.status).toBe(200);
      expect(res.body.data.addressedToLevel).toBeNull();
      expect(res.body.data.status).toBe("ESCALATED_TO_TECH");

      const tl = await timeline(queryId, fixtures.stateOfficerToken);
      expect(tl.body.data.events.map((e: any) => e.type)).toEqual([
        "RAISED",
        "FORWARDED",
        "FORWARDED",
        "ESCALATED_TO_TECH",
      ]);
    });

    test("a terminal (escalated) query cannot be forwarded or resolved again", async () => {
      const forward = await request(app)
        .post(`/api/queries/${queryId}/forward`)
        .set("Authorization", `Bearer ${fixtures.stateOfficerToken}`)
        .send({});
      expect(forward.status).toBe(403); // no longer addressed to Level 1 (addressedToLevel is null)

      const resolve = await request(app)
        .post(`/api/queries/${queryId}/resolve`)
        .set("Authorization", `Bearer ${fixtures.stateOfficerToken}`)
        .send({ resolutionNote: "Trying anyway." });
      expect(resolve.status).toBe(403);
    });

    test("the original Level 4 raiser can still see their query's full timeline", async () => {
      const tl = await timeline(queryId, fixtures.officerToken);
      expect(tl.status).toBe(200);
      expect(tl.body.data.query.status).toBe("ESCALATED_TO_TECH");
    });

    test("an unrelated Level 3 admin cannot read this query's timeline by guessing its id", async () => {
      const tl = await timeline(queryId, fixtures.adminBToken);
      expect(tl.status).toBe(403);
    });
  });

  describe("resolve at each level", () => {
    test("Level 3 raises and Level 3 (a different admin, wrong scope) cannot resolve", async () => {
      const raised = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ issue: "EVM firmware mismatch", description: "Booth 1's EVM reports an old firmware version." });
      expect(raised.status).toBe(201);
      expect(raised.body.data.originLevel).toBe(3);
      expect(raised.body.data.addressedToLevel).toBe(2);
      const id = raised.body.data.id;

      const wrongDistrict = await request(app)
        .post(`/api/queries/${id}/resolve`)
        .set("Authorization", `Bearer ${fixtures.deoYToken}`)
        .send({ resolutionNote: "Not my district." });
      expect(wrongDistrict.status).toBe(403);

      const resolved = await request(app)
        .post(`/api/queries/${id}/resolve`)
        .set("Authorization", `Bearer ${fixtures.deoXToken}`)
        .send({ resolutionNote: "Confirmed — firmware is current, false alarm." });
      expect(resolved.status).toBe(200);
      expect(resolved.body.data.status).toBe("RESOLVED");
      expect(resolved.body.data.resolvedAt).toBeTruthy();

      const conflict = await request(app)
        .post(`/api/queries/${id}/resolve`)
        .set("Authorization", `Bearer ${fixtures.deoXToken}`)
        .send({ resolutionNote: "Trying to resolve it twice." });
      expect(conflict.status).toBe(409);
    });

    test("a query raised directly by a DEO (Level 2) is addressed to Level 1 and resolved by the state officer", async () => {
      const raised = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.deoXToken}`)
        .send({ issue: "District-wide ballot shortage", description: "Multiple constituencies report low ballot stock." });
      expect(raised.status).toBe(201);
      expect(raised.body.data.originLevel).toBe(2);
      expect(raised.body.data.addressedToLevel).toBe(1);
      expect(raised.body.data.districtId).toBe(fixtures.districtX.id);

      const resolved = await request(app)
        .post(`/api/queries/${raised.body.data.id}/resolve`)
        .set("Authorization", `Bearer ${fixtures.stateOfficerToken}`)
        .send({ resolutionNote: "Emergency stock dispatched state-wide." });
      expect(resolved.status).toBe(200);
      expect(resolved.body.data.status).toBe("RESOLVED");
    });

    test("a query raised directly by the state officer (Level 1) is immediately ESCALATED_TO_TECH with no addressee", async () => {
      const raised = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.stateOfficerToken}`)
        .send({ issue: "EVM firmware supply-chain compromise suspected", description: "State-level investigation needed." });

      expect(raised.status).toBe(201);
      expect(raised.body.data.originLevel).toBe(1);
      expect(raised.body.data.addressedToLevel).toBeNull();
      expect(raised.body.data.status).toBe("ESCALATED_TO_TECH");

      const tl = await timeline(raised.body.data.id, fixtures.stateOfficerToken);
      expect(tl.body.data.events).toHaveLength(1);
      expect(tl.body.data.events[0].type).toBe("RAISED");
    });
  });

  describe("scoping — a Level 3 admin only ever sees their own constituency's Level-3 inbox", () => {
    test("a query addressed to Level 3 in constituency A is invisible to constituency B's admin", async () => {
      const raised = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ issue: "Scoping check", description: "Should only be visible to admin A." });
      const id = raised.body.data.id;

      const listA = await request(app).get("/api/queries").set("Authorization", `Bearer ${fixtures.adminToken}`);
      expect(listA.body.data.some((q: any) => q.id === id)).toBe(true);

      const listB = await request(app).get("/api/queries").set("Authorization", `Bearer ${fixtures.adminBToken}`);
      expect(listB.body.data.some((q: any) => q.id === id)).toBe(false);

      const resolveAttempt = await request(app)
        .post(`/api/queries/${id}/resolve`)
        .set("Authorization", `Bearer ${fixtures.adminBToken}`)
        .send({ resolutionNote: "Trying to resolve someone else's constituency's query." });
      expect(resolveAttempt.status).toBe(403);
    });
  });

  describe("validation / adversarial input — no crash, no stack trace leak", () => {
    test("raising with an empty issue is rejected cleanly", async () => {
      const res = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ issue: "", description: "Valid description." });
      expect(res.status).toBe(400);
    });

    test("the station administrator can delete a scoped query and its timeline", async () => {
      const raised = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ issue: "Delete action check", description: "A scoped query for deletion." });
      const id = raised.body.data.id;
      const deleted = await request(app)
        .delete(`/api/queries/${id}`)
        .set("Authorization", `Bearer ${fixtures.adminToken}`);
      expect(deleted.status).toBe(200);
      expect(deleted.body.data.deleted).toBe(true);
      expect((await timeline(id, fixtures.adminToken)).status).toBe(404);
    });

    test("raising with an empty description is rejected cleanly", async () => {
      const res = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ issue: "Valid issue", description: "" });
      expect(res.status).toBe(400);
    });

    test("raising with an oversized description is rejected cleanly", async () => {
      const res = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ issue: "Valid issue", description: "x".repeat(5000) });
      expect(res.status).toBe(400);
    });

    test("emoji/unicode in issue and description is accepted, not a crash", async () => {
      const res = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ issue: "EVM 🔥 malfunction", description: "Screen shows 🧩 garbled glyphs — 你好." });
      expect(res.status).toBe(201);
    });

    test("a garbage/malformed query id on GET returns a clean 404, not a 500", async () => {
      const res = await request(app)
        .get("/api/queries/not-a-real-id;DROP TABLE queries;")
        .set("Authorization", `Bearer ${fixtures.adminToken}`);
      expect(res.status).toBe(404);
    });

    test("a garbage query id on resolve returns a clean 404, not a 500", async () => {
      const res = await request(app)
        .post("/api/queries/does-not-exist/resolve")
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ resolutionNote: "n/a" });
      expect(res.status).toBe(404);
    });

    test("a voterId outside the raiser's own scope is rejected, not leaked", async () => {
      const res = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ issue: "Voter mismatch attempt", description: "...", voterId: fixtures.voterB1.voterId });
      expect(res.status).toBe(400);
    });

    test("an unauthenticated request is rejected", async () => {
      const res = await request(app).get("/api/queries");
      expect(res.status).toBe(401);
    });

    test("the legacy PATCH resolve alias still works", async () => {
      const raised = await request(app)
        .post("/api/queries")
        .set("Authorization", `Bearer ${fixtures.officerToken}`)
        .send({ issue: "Legacy path check", description: "Exercising the PATCH alias." });
      const id = raised.body.data.id;

      const res = await request(app)
        .patch(`/api/queries/${id}/resolve`)
        .set("Authorization", `Bearer ${fixtures.adminToken}`)
        .send({ resolutionNote: "Resolved via the legacy PATCH alias." });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe("RESOLVED");
    });
  });
});
