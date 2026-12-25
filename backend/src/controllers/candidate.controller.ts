import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ok } from "../utils/apiResponse";
import { candidateService } from "../services/candidate.service";
import { AppError } from "../errors/AppError";

export const candidateController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    return ok(res, candidateService.listForConstituency(req.user.constituencyId));
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    return ok(res, candidateService.getByIdForConstituency(req.params.id, req.user.constituencyId));
  }),
};
