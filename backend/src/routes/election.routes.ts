import { Router } from "express";
import { electionController } from "../controllers/election.controller";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";
import { validate } from "../middleware/validate.middleware";
import { startElectionSchema, startScopedElectionSchema, stopScopedElectionSchema } from "../validators/election.validators";

export const electionRoutes = Router();

electionRoutes.get("/status", authenticate, electionController.status);
electionRoutes.get(
  "/control",
  authenticate,
  requireRole("DISTRICT_ELECTION_OFFICER", "STATE_ADMIN_ELECTION_OFFICER"),
  electionController.controlList
);
electionRoutes.post(
  "/control/stop",
  authenticate,
  requireRole("DISTRICT_ELECTION_OFFICER", "STATE_ADMIN_ELECTION_OFFICER"),
  validate({ body: stopScopedElectionSchema }),
  electionController.stopScoped
);
electionRoutes.post(
  "/control/start",
  authenticate,
  requireRole("STATE_ADMIN_ELECTION_OFFICER"),
  validate({ body: startScopedElectionSchema }),
  electionController.startScoped
);
electionRoutes.post(
  "/start",
  authenticate,
  requireRole("ADMIN"),
  validate({ body: startElectionSchema }),
  electionController.start
);
electionRoutes.post("/close", authenticate, requireRole("ADMIN"), electionController.close);
