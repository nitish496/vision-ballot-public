import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError";
import { env } from "../config/env";
import { timingSafeEqual } from 'crypto';

// Auth for hardware, not humans. The ESP32 EVM can't do a JWT login flow, so
// it authenticates with a single shared secret sent on every request
// instead — the same pattern as an API key. Compared to the officer JWT
// flow this is intentionally weaker (one static secret, no expiry), which is
// exactly why this middleware guards ONLY the one device-facing route
// (POST /api/evm/vote) and why that route can only ever act inside a
// session an authenticated officer already armed (see evmSession.service) —
// the device key alone can never itself select a voter or a candidate.
export function authenticateDevice(req: Request, _res: Response, next: NextFunction) {
  const key = req.headers["x-evm-device-key"];
  if (!key || typeof key !== "string" || Buffer.byteLength(key) !== Buffer.byteLength(env.EVM_DEVICE_KEY) ||
      !timingSafeEqual(Buffer.from(key), Buffer.from(env.EVM_DEVICE_KEY))) {
    return next(AppError.unauthenticated("Invalid or missing EVM device key."));
  }
  next();
}
