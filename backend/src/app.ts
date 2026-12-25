import express from "express";
import cors from "cors";
import helmet from "helmet";
import { apiRouter } from "./routes";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.middleware";
import { apiRateLimiter, evmStatusRateLimiter } from "./middleware/rateLimit.middleware";
import { env, isTest, corsOrigins } from "./config/env";
import { AppError } from "./errors/AppError";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      // Allow the configured deployed frontend origin(s), plus any localhost
      // origin — the latter so the frontend can be run locally (e.g. via
      // `python3 -m http.server`) against this same live/deployed backend
      // for testing, without needing to touch the deployment's CORS config.
      // A browser running on someone else's machine can never send a
      // "localhost" Origin header for THIS server, so this doesn't widen who
      // can actually use the API from outside.
      origin(origin, callback) {
        if (!origin) return callback(null, true); // same-origin / non-browser clients
        if (corsOrigins.includes(origin)) return callback(null, true);
        if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
          return callback(null, true);
        }
        // The local static server can also be opened using the Mac's LAN
        // IP. Allow private IPv4 origins only outside production.
        if (env.NODE_ENV !== "production") {
          try {
            const url = new URL(origin);
            const octets = url.hostname.split(".").map(Number);
            const privateIp = octets.length === 4 && octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) &&
              (octets[0] === 10 || (octets[0] === 192 && octets[1] === 168) ||
                (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31));
            if (privateIp && /^(http:|https:)$/.test(url.protocol)) return callback(null, true);
          } catch { /* handled by the rejection below */ }
        }
        // A rejected origin is a client-side mistake, not a server fault, so it
        // throws an AppError -> clean 403 from the error handler. A bare Error
        // here would fall through to the generic 500 path and print a stack
        // trace to the server log on every stray cross-origin request.
        return callback(
          AppError.forbidden(`Origin ${origin} is not allowed by CORS.`)
        );
      },
      credentials: true,
    })
  );
  // Body size cap — an oversized JSON payload should be rejected outright,
  // not accepted and then choke a downstream Zod schema.
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => res.set('Cache-Control', 'no-store').json({ status: "ok", service: "vision-ballot" }));

  // API-wide rate limit backstop (login has its own tighter limiter on top
  // of this — see routes/auth.routes.ts). Skipped in the test env so the
  // existing test suite's rapid-fire requests don't start tripping it.
  if (!isTest) {
    // Polling has a separate bounded budget; it must not exhaust the
    // general budget and block the physical vote/cancel request.
    app.get("/api/evm/status", evmStatusRateLimiter);
    app.use("/api", (req, res, next) => {
      if (req.method === "GET" && req.path === "/evm/status") return next();
      return apiRateLimiter(req, res, next);
    });
  }

  app.use("/api", apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
