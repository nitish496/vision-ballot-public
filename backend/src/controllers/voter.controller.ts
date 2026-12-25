import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ok } from "../utils/apiResponse";
import { voterService } from "../services/voter.service";
import { AppError } from "../errors/AppError";

export const voterController = {
  roll: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const { q, limit } = req.query as unknown as { q?: string; limit: number };
    return ok(res, voterService.boothRoll(req.user, q, limit));
  }),

  verify: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const result = voterService.verify(req.body.voterId, req.user, req.body.descriptor, req.body.useRecentVerification === true);
    return ok(res, result);
  }),
};
