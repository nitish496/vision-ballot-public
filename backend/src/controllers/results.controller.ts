import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ok } from "../utils/apiResponse";
import { resultsService } from "../services/results.service";
import { exportService } from "../services/export.service";
import { AppError } from "../errors/AppError";
import { constituencyRepository } from "../repositories/constituency.repository";

function allowedConstituencies(req: Request) {
  if (!req.user) throw AppError.unauthenticated();
  if (req.user.role === "STATE_ADMIN_ELECTION_OFFICER") return constituencyRepository.listAll();
  if (req.user.role === "DISTRICT_ELECTION_OFFICER" && req.user.districtId) {
    return constituencyRepository.listByDistrict(req.user.districtId);
  }
  throw AppError.forbidden("You do not have permission to access election results.");
}

function selectedConstituencyId(req: Request): string {
  const allowed = allowedConstituencies(req);
  const requested = typeof req.query.constituencyId === "string" ? req.query.constituencyId : "";
  if (requested) {
    if (!allowed.some((constituency) => constituency.id === requested)) {
      throw AppError.forbidden("You do not have permission to access results for this constituency.");
    }
    return requested;
  }
  if (allowed.length === 1) return allowed[0].id;
  throw AppError.validation("Choose a constituency to view its final results.");
}

export const resultsController = {
  scope: asyncHandler(async (req: Request, res: Response) => {
    const constituencies = allowedConstituencies(req).map(({ id, name, districtId }) => ({ id, name, districtId }));
    return ok(res, { constituencies });
  }),

  get: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const constituencyId = selectedConstituencyId(req);
    return ok(res, { ...resultsService.get(constituencyId), constituencyId });
  }),

  exportCsv: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const results = resultsService.get(selectedConstituencyId(req));
    if (!results.available) {
      return res.status(200).json({ success: true, data: results });
    }
    const csv = exportService.toCsv(results);
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", 'attachment; filename="voteguard-results.csv"');
    return res.status(200).send(csv);
  }),

  exportPdf: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const results = resultsService.get(selectedConstituencyId(req));
    if (!results.available) {
      return res.status(200).json({ success: true, data: results });
    }
    const pdf = await exportService.toPdf(results);
    res.setHeader("Content-Type", "application/pdf");
    const safeName = results.constituency.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName || "constituency"}-election-results.pdf"`);
    return res.status(200).send(pdf);
  }),
};
