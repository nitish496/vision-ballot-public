import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ok } from "../utils/apiResponse";
import { authService } from "../services/auth.service";
import { faceVerificationService } from "../services/faceVerification.service";
import { AppError } from "../errors/AppError";

export const authController = {
  login: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.login(req.body);
    return ok(res, result);
  }),

  faceVerify: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    if (req.body.consent !== true) {
      throw AppError.forbidden("Consent is required for the camera face-presence check.");
    }
    const result = faceVerificationService.verify(req.user, req.body.attempt, req.body.descriptor, {
      consent: req.body.consent,
      presenceDetected: req.body.presenceDetected,
    });
    return ok(res, result);
  }),
};
