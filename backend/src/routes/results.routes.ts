import { Router } from "express";
import { resultsController } from "../controllers/results.controller";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";
import { requireFaceVerified } from "../middleware/requireFaceVerified.middleware";

export const resultsRoutes = Router();

// Enforce the same policy for JSON and both downloadable exports. UI hiding
// alone is not authorization. Final tallies remain closed-election only.
resultsRoutes.use(
  authenticate,
  requireRole("DISTRICT_ELECTION_OFFICER", "STATE_ADMIN_ELECTION_OFFICER"),
  requireFaceVerified
);
resultsRoutes.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
resultsRoutes.get("/", resultsController.get);
resultsRoutes.get("/scope", resultsController.scope);
resultsRoutes.get("/export/csv", resultsController.exportCsv);
resultsRoutes.get("/export/pdf", resultsController.exportPdf);
