import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ok } from "../utils/apiResponse";
import { electionService } from "../services/election.service";
import { AppError } from "../errors/AppError";

export const electionController = {
  controlList: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    return ok(res, electionService.controlList(req.user));
  }),

  stopScoped: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    return ok(res, electionService.stopForOfficer(req.user, req.body.electionId));
  }),

  startScoped: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const election = electionService.startForStateOfficer(req.user, req.body.constituencyId, req.body.name);
    return ok(res, election);
  }),

  status: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    return ok(res, electionService.status(req.user.constituencyId));
  }),

  start: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const election = electionService.start(req.user.constituencyId, req.user.userId, req.body.name);
    return ok(res, election);
  }),

  close: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const election = electionService.close(req.user.constituencyId, req.user.userId);
    return ok(res, election);
  }),
};
