import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError";

// Enforces the flow the spec's diagram implies (Login -> Face Verification
// Demo -> ... -> Cast Vote): a Booth Officer must have a successful
// POST /api/auth/face-verify on record for their CURRENT token before they
// can verify a voter or cast a vote. Must run after `authenticate`.
//
// This only checks the token's `faceVerified` claim — it does not re-run
// verification itself. The claim can only get onto a token by actually
// passing faceVerificationService.verify() (see auth.controller.ts), so
// there is no way to reach a gated route without a real (prototype-scale)
// pass through face verification first.
export function requireFaceVerified(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(AppError.unauthenticated());
  if (!req.user.faceVerified) {
    return next(
      new AppError(
        "FACE_VERIFICATION_FAILED",
        "Face verification is required before this action. Call POST /api/auth/face-verify first."
      )
    );
  }
  next();
}
