import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ok } from "../utils/apiResponse";
import { dashboardService } from "../services/dashboard.service";
import { AppError } from "../errors/AppError";

export const dashboardController = {
  admin: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    return ok(res, dashboardService.adminDashboard(req.user.constituencyId));
  }),

  booth: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    if (!req.user.boothId) throw AppError.forbidden("Your account is not assigned to a polling booth.");
    return ok(res, dashboardService.boothDashboard(req.user.boothId, req.user.constituencyId));
  }),
};
