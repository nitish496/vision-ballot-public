import jwt from "jsonwebtoken";
import { env } from "../config/env";
import type { JwtPayload } from "../types/jwt.types";

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN as any });
}

// Returns null on any failure (expired, malformed, wrong secret) — callers
// (auth middleware) turn that into a clean 401, never a stack trace.
export function verifyToken(token: string): JwtPayload | null {
  try {
    return jwt.verify(token, env.JWT_SECRET) as JwtPayload;
  } catch {
    return null;
  }
}
