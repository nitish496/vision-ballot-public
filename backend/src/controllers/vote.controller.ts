import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { created } from "../utils/apiResponse";
import { voteService } from "../services/vote.service";
import { AppError } from "../errors/AppError";

export const voteController = {
  cast: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const result = voteService.cast(req.body, req.user);
    return created(res, result);
  }),
};
