import { Router } from "express";
import { dashboardController } from "../controllers/dashboard.controller";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";

export const dashboardRoutes = Router();

dashboardRoutes.get("/admin", authenticate, requireRole("ADMIN"), dashboardController.admin);
dashboardRoutes.get("/booth", authenticate, requireRole("BOOTH_OFFICER"), dashboardController.booth);
