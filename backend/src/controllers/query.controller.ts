import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { created, ok } from "../utils/apiResponse";
import { queryService } from "../services/query.service";
import { AppError } from "../errors/AppError";

export const queryController = {
  delete: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    return ok(res, queryService.deleteQuery(req.user, req.params.id));
  }),
  create: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const result = queryService.raiseQuery(req.user, req.body);
    return created(res, result);
  }),

  list: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    return ok(res, queryService.listQueriesForUser(req.user));
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    return ok(res, queryService.getQueryWithTimeline(req.user, req.params.id));
  }),

  forward: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const result = queryService.forwardQuery(req.user, req.params.id, req.body.note);
    return ok(res, result);
  }),

  resolve: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const result = queryService.resolveQuery(req.user, req.params.id, req.body.resolutionNote);
    return ok(res, result);
  }),
};
