import { Router, type NextFunction, type Request, type Response } from "express";
import { enrollmentController } from "../controllers/enrollment.controller";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";
import { isStrictFaceMode } from "../config/env";
import { requireFaceVerified } from "../middleware/requireFaceVerified.middleware";
import { validate } from "../middleware/validate.middleware";
import {
  enrollOfficerSchema,
  enrollVoterSchema,
  resetEnrollmentSchema,
  testEnrollmentSchema,
} from "../validators/enrollment.validators";

// Strict enrollment requires an already face-verified administrator.
// The initial trusted reference must be provisioned offline by an operator.
export const enrollmentRoutes = Router();
const requireEnrollmentRole = isStrictFaceMode
  ? requireRole("ADMIN", "STATE_ADMIN_ELECTION_OFFICER")
  : requireRole("ADMIN");
const requireEnrollmentStatusFace = isStrictFaceMode
  ? requireFaceVerified
  : (_req: Request, _res: Response, next: NextFunction) => next();

enrollmentRoutes.get("/status", authenticate, requireEnrollmentRole, requireEnrollmentStatusFace, enrollmentController.status);

enrollmentRoutes.post(
  "/officer",
  authenticate,
  requireEnrollmentRole,
  validate({ body: enrollOfficerSchema }),
  enrollmentController.enrollOfficer
);

enrollmentRoutes.post(
  "/voter",
  authenticate,
  requireEnrollmentRole,
  validate({ body: enrollVoterSchema }),
  enrollmentController.enrollVoter
);

enrollmentRoutes.post(
  "/reset",
  authenticate,
  requireEnrollmentRole,
  validate({ body: resetEnrollmentSchema }),
  enrollmentController.reset
);

// Dry run: compare a capture against what's on file without issuing a token
// or changing anything, so an enrollment can be confirmed before polling day.
enrollmentRoutes.post(
  "/test",
  authenticate,
  requireEnrollmentRole,
  validate({ body: testEnrollmentSchema }),
  enrollmentController.test
);
