import rateLimit from "express-rate-limit";
import { isIP } from "node:net";
import type { Request } from "express";
import { isProd } from "../config/env";

/**
 * Render routes public traffic through Cloudflare and its load balancer, so
 * req.ip otherwise identifies the proxy shared by every visitor. On the
 * production Render service, Cloudflare overwrites CF-Connecting-IP with the
 * actual client address. Local/test runs continue to use Express's req.ip.
 */
export function resolveRateLimitIp(
  request: Pick<Request, "get" | "ip">,
  production = isProd
): string {
  const forwardedClientIp = production ? request.get("CF-Connecting-IP")?.trim() : undefined;
  return forwardedClientIp && isIP(forwardedClientIp) ? forwardedClientIp : request.ip ?? "unknown";
}

const rateLimitProxyOptions = {
  keyGenerator: (request: Request) => resolveRateLimitIp(request),
  // Render's X-Forwarded-For chain is not trusted here; use its overwritten
  // CF-Connecting-IP header instead to avoid spoofable forwarded values.
  validate: { xForwardedForHeader: false },
};

// Login gets its own tighter limit — slows down brute-force password
// guessing without adding infrastructure.
export const loginRateLimiter = rateLimit({
  ...rateLimitProxyOptions,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: "RATE_LIMITED",
    message: "Too many login attempts. Please wait a few minutes and try again.",
  },
});

// General API-wide limiter, applied to every request (see app.ts). Login
// abuse is covered above at a tighter threshold; this backstop exists for
// everything else an attacker could hammer without ever touching /auth —
// voter-ID enumeration via /voters/verify, vote-guessing via /votes,
// scraping /results or /queries, etc. Generous enough not to bother a real
// demo session, tight enough to blunt a script.
export const apiRateLimiter = rateLimit({
  ...rateLimitProxyOptions,
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: "RATE_LIMITED",
    message: "Too many requests. Please slow down and try again shortly.",
  },
});

export const evmStatusRateLimiter = rateLimit({
  ...rateLimitProxyOptions,
  windowMs: 15 * 60 * 1000,
  limit: 900,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: "RATE_LIMITED", message: "Too many EVM status requests. Please wait before retrying." },
});
