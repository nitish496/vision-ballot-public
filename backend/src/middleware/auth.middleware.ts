import type { NextFunction, Request, Response } from "express";
import { verifyToken } from "../utils/jwt";
import { AppError } from "../errors/AppError";
import { userRepository } from "../repositories/user.repository";
import { boothRepository } from "../repositories/booth.repository";
import { constituencyRepository } from "../repositories/constituency.repository";
import { districtRepository } from "../repositories/district.repository";
import { isLocalPasswordPreview, isStrictFaceMode } from "../config/env";

// Reads "Authorization: Bearer <token>", verifies it, and attaches the
// decoded payload to req.user. Every route that isn't public goes through
// this before anything else — no controller trusts client-supplied identity.
//
// A valid signature is not enough. A JWT is a snapshot of who someone was
// when they logged in, and it stays validly signed for its full lifetime
// even if the rows it points at are gone. That is not a rare edge case
// here: this demo runs on a free hosting tier with no persistent disk, so
// the database is wiped and re-seeded on every deploy, restart and idle
// spin-down — and re-seeding hands out brand new ids. Anyone whose tab was
// open across a spin-down is holding a token that references rows which no
// longer exist.
//
// Without the checks below, the first thing such a session touched blew up
// as a foreign-key violation deep in a service — a 500 "Something went
// wrong. Please try again." that no amount of retrying fixes, with no hint
// that the real answer is "sign in again". (query.service.ts used to carry
// its own copy of this guard for one route; that is no longer needed now
// that it is enforced centrally for every authenticated route.)
//
// Cost is one primary-key lookup per referenced row — an indexed hit on a
// local SQLite file.
export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return next(AppError.unauthenticated());
  }

  const token = header.slice("Bearer ".length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    return next(AppError.unauthenticated("Invalid or expired session. Please log in again."));
  }

  // The account itself.
  const account = userRepository.findById(payload.userId);
  if (!account) {
    return next(
      AppError.unauthenticated(
        "Your session refers to an account that no longer exists. Please sign in again."
      )
    );
  }

  // The rows the token's scope points at. Anything a service would later
  // use as a foreign key is checked here instead of failing as a 500.
  if (payload.constituencyId && !constituencyRepository.findById(payload.constituencyId)) {
    return next(
      AppError.unauthenticated(
        "Your session refers to a constituency that no longer exists. Please sign in again."
      )
    );
  }
  if (payload.boothId && !boothRepository.findById(payload.boothId)) {
    return next(
      AppError.unauthenticated(
        "Your session refers to a polling booth that no longer exists. Please sign in again."
      )
    );
  }
  if (payload.districtId && !districtRepository.findById(payload.districtId)) {
    return next(
      AppError.unauthenticated(
        "Your session refers to a district that no longer exists. Please sign in again."
      )
    );
  }

  // A token's signature does not grant the account's OLD permissions after
  // reassignment. Compare authoritative scope, not only row existence.
  if (account.role !== payload.role || account.constituencyId !== payload.constituencyId ||
      (account.boothId ?? null) !== (payload.boothId ?? null) ||
      (account.districtId ?? null) !== (payload.districtId ?? null)) {
    return next(AppError.unauthenticated('Your account permissions have changed. Please sign in again.'));
  }
  // Use the matched router location, never the query string or a suffix
  // match that could exempt another protected endpoint.
  const isFaceVerify = req.method === "POST" &&
    req.baseUrl.toLowerCase() === "/api/auth" &&
    /^\/face-verify\/?$/i.test(req.path);
  // Password-only local preview is deliberately read-only. The preview
  // server binds to 127.0.0.1, and explicit route-level face gates (votes,
  // voter verification, and results) remain in force even for GET requests.
  const localReadOnlyPreview = isLocalPasswordPreview && req.method === "GET";
  if (isStrictFaceMode && payload.faceVerified !== true && !isFaceVerify && !localReadOnlyPreview) {
    return next(AppError.forbidden("Face verification is required before this action."));
  }
  req.user = payload;
  next();
}
