import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { seedBaseFixtures, type Fixtures } from "./fixtures";

describe("Auth", () => {
  const app = createApp();
  let fixtures: Fixtures;

  beforeAll(async () => {
    migrateTestDb();
    fixtures = await seedBaseFixtures();
  });
  afterAll(() => closeTestDb());

  test("valid login returns a token and does not leak the password hash", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: fixtures.admin.username, password: "Admin@123" });

    expect(res.status).toBe(200);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.username).toBe(fixtures.admin.username);
    expect(res.body.data.user.passwordHash).toBeUndefined();
  });

  test("invalid password is rejected with a generic message", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: fixtures.admin.username, password: "wrong-password" });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });

  test("unknown username is rejected with the same generic message", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: "does-not-exist", password: "whatever" });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
    expect(res.body.message).toBe("Invalid username or password.");
  });

  test("emoji and oversized input in login body never crash the server", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: "😀".repeat(50), password: "🔥".repeat(300) });

    // Either a clean validation error (too long) or a clean auth failure —
    // never a 500, never an unhandled exception.
    expect([400, 401]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });

  test("malformed JSON body returns a clean 400, not a 500", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{not valid json");

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  test("face verification succeeds for a user with a face reference on file", async () => {
    const res = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.officerToken}`)
      .send({ consent: true,});

    expect(res.status).toBe(200);
    expect(res.body.data.verified).toBe(true);
  });

  test("face verification fails cleanly for a user with no face reference on file", async () => {
    const res = await request(app)
      .post("/api/auth/face-verify")
      .set("Authorization", `Bearer ${fixtures.officerNoFaceToken}`)
      .send({ consent: true,});

    expect(res.status).toBe(200);
    expect(res.body.data.verified).toBe(false);
  });
});
