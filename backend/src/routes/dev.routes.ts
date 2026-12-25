import { Router } from "express";
import { devController } from "../controllers/dev.controller";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";
import { validate } from "../middleware/validate.middleware";
import { castVoteSchema } from "../validators/vote.validators";

// DEV ONLY — mounted in app.ts only when NODE_ENV !== "production". A
// hardware-vote-simulation bypass has no reason to ever exist in production,
// demo or not, so it stays out of the separate demoResetRoutes below.
export const devRoutes = Router();

devRoutes.post(
  "/evm/vote",
  authenticate,
  requireRole("BOOTH_OFFICER"),
  validate({ body: castVoteSchema }),
  devController.simulateEvmVote
);

// election/reset moved to demoReset.routes.ts — it's the one /dev endpoint
// that's also mounted in production, but only when the deployment has
// explicitly opted in (ALLOW_DEMO_RESET=true). See routes/index.ts.
