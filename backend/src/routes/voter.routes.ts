import { Router } from "express";
import { voterController } from "../controllers/voter.controller";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";
import { requireFaceVerified } from "../middleware/requireFaceVerified.middleware";
import { validate } from "../middleware/validate.middleware";
import { verifyVoterSchema, boothRollQuerySchema } from "../validators/voter.validators";

export const voterRoutes = Router();

voterRoutes.post(
  "/verify",
  authenticate,
  requireRole("BOOTH_OFFICER"),
  requireFaceVerified,
  validate({ body: verifyVoterSchema }),
  voterController.verify
);

// The booth's own electoral roll. Same guard as /verify — a booth officer,
// face-verified, scoped to their own booth by the token.
voterRoutes.get(
  "/roll",
  authenticate,
  requireRole("BOOTH_OFFICER"),
  requireFaceVerified,
  validate({ query: boothRollQuerySchema }),
  voterController.roll
);
