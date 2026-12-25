import type { Response } from "express";

// Every successful response goes through this so the JSON shape is
// predictable across all endpoints, matching CLAUDE.md's "no endpoint should
// surprise the client" convention.
export function ok<T>(res: Response, data: T, status = 200) {
  return res.status(status).json({ success: true, data });
}

export function created<T>(res: Response, data: T) {
  return ok(res, data, 201);
}
