// The deployed frontend origin is configured via CORS_ORIGIN, but the same
// live/deployed backend also needs to be usable from a frontend running
// locally (e.g. `python3 -m http.server`) for testing before deploying —
// see app.ts's cors() origin function.
import request from "supertest";
import { createApp } from "../src/app";
import { migrateTestDb, closeTestDb } from "./testDb";
import { env } from "../src/config/env";

describe("CORS", () => {
  const app = createApp();

  beforeAll(() => migrateTestDb());
  afterAll(() => closeTestDb());

  test("a localhost origin is always allowed, regardless of CORS_ORIGIN", async () => {
    const res = await request(app)
      .get("/health")
      .set("Origin", "http://localhost:8000");
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:8000");
  });

  test("a 127.0.0.1 origin on any port is always allowed too", async () => {
    const res = await request(app)
      .get("/health")
      .set("Origin", "http://127.0.0.1:5500");
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe("http://127.0.0.1:5500");
  });

  test("an unrelated third-party origin is rejected", async () => {
    const res = await request(app)
      .get("/health")
      .set("Origin", "https://not-vision-ballot.example.com");
    // cors() surfaces a rejected origin as a thrown error, handled by the
    // app's error handler — the request does not get the CORS header that
    // would let the browser's JS actually read the response.
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    // ...and it must be a clean 403, not a 500. A bare Error here used to
    // fall through to the generic unknown-error path, which meant every
    // stray cross-origin request answered 500 INTERNAL_ERROR and dumped a
    // stack trace into the server log.
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("FORBIDDEN");
  });

  test("a preflight OPTIONS from a disallowed origin is also a clean 403", async () => {
    const res = await request(app)
      .options("/api/auth/login")
      .set("Origin", "https://not-vision-ballot.example.com")
      .set("Access-Control-Request-Method", "POST");
    expect(res.status).toBe(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  test("a request with no Origin header (same-origin / non-browser) is unaffected", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
  });

  test("a local hardware demo can access the API from a private LAN frontend", async () => {
    const origin = "http://192.168.1.42:3000";
    const res = await request(app).get("/health").set("Origin", origin);
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(origin);
  });

  test("private LAN origins remain rejected in production", async () => {
    const previous = env.NODE_ENV;
    env.NODE_ENV = "production";
    try {
      const res = await request(app).get("/health").set("Origin", "http://192.168.1.42:3000");
      expect(res.status).toBe(403);
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    } finally { env.NODE_ENV = previous; }
  });
});
