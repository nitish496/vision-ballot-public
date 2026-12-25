import { resolveRateLimitIp } from "../src/middleware/rateLimit.middleware";
import type { Request } from "express";

describe("Render-aware rate-limit client identity", () => {
  const makeRequest = (headers: Record<string, string>, ip = "10.0.0.4") => ({
    ip,
    get: (name: string) => headers[name.toLowerCase()],
  }) as unknown as Pick<Request, "get" | "ip">;

  it("uses Cloudflare's validated client IP on production requests", () => {
    const request = makeRequest({
      "cf-connecting-ip": "203.0.113.25",
      "x-forwarded-for": "198.51.100.200, 203.0.113.25",
    });
    expect(resolveRateLimitIp(request, true)).toBe("203.0.113.25");
  });

  it("ignores caller supplied proxy headers outside production", () => {
    const request = makeRequest({ "cf-connecting-ip": "203.0.113.25" }, "127.0.0.1");
    expect(resolveRateLimitIp(request, false)).toBe("127.0.0.1");
  });

  it("falls back to the socket IP when the trusted header is invalid", () => {
    const request = makeRequest({ "cf-connecting-ip": "not-an-ip" }, "10.0.0.4");
    expect(resolveRateLimitIp(request, true)).toBe("10.0.0.4");
  });
});
