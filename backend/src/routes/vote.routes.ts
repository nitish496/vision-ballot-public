import { Router } from "express";
import { voteController } from "../controllers/vote.controller";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";
import { requireFaceVerified } from "../middleware/requireFaceVerified.middleware";
import { validate } from "../middleware/validate.middleware";
import { castVoteSchema } from "../validators/vote.validators";

export const voteRoutes = Router();

voteRoutes.post(
  "/",
  authenticate,
  requireRole("BOOTH_OFFICER"),
  requireFaceVerified,
  validate({ body: castVoteSchema }),
  voteController.cast
);
