import { Router } from "express";
import { devController } from "../controllers/dev.controller";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";

// The one /dev capability that's also mounted in production — but only on a
// deployment that has explicitly set ALLOW_DEMO_RESET=true (see
// routes/index.ts and config/env.ts). Exists so a live demo can be replayed
// without a terminal DB reset between runs. Still authenticated + ADMIN-only,
// and services/devReset.service.ts refuses to run in production a second
// time unless that same flag is set — belt and braces, not one gate alone.
export const demoResetRoutes = Router();

demoResetRoutes.post("/election/reset", authenticate, requireRole("ADMIN"), devController.resetElection);
