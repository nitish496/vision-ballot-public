import { Router } from "express";
import { queryController } from "../controllers/query.controller";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";
import { validate } from "../middleware/validate.middleware";
import {
  raiseQuerySchema,
  forwardQuerySchema,
  resolveQuerySchema,
  queryIdParamSchema,
} from "../validators/query.validators";

export const queryRoutes = Router();

// Levels 4/3/2/1 (any authenticated officer) can raise a new query — the
// service derives who/where entirely from the JWT.
queryRoutes.post("/", authenticate, validate({ body: raiseQuerySchema }), queryController.create);

// Scoped list: every role gets their own raised queries, plus (for
// Levels 3/2/1) their addressee inbox within their own scope.
queryRoutes.get("/", authenticate, queryController.list);

queryRoutes.get("/:id", authenticate, validate({ params: queryIdParamSchema }), queryController.getById);
queryRoutes.delete("/:id", authenticate, validate({ params: queryIdParamSchema }), queryController.delete);

const UPPER_LEVELS = ["ADMIN", "DISTRICT_ELECTION_OFFICER", "STATE_ADMIN_ELECTION_OFFICER"] as const;

// Only Levels 3/2/1 can forward or resolve — Level 4 (Booth Officer) can
// only raise and view its own queries' status/timeline.
queryRoutes.post(
  "/:id/forward",
  authenticate,
  requireRole(...UPPER_LEVELS),
  validate({ params: queryIdParamSchema, body: forwardQuerySchema }),
  queryController.forward
);
queryRoutes.post(
  "/:id/resolve",
  authenticate,
  requireRole(...UPPER_LEVELS),
  validate({ params: queryIdParamSchema, body: resolveQuerySchema }),
  queryController.resolve
);

// Back-compat alias: the pre-hierarchy frontend/callers used PATCH here.
queryRoutes.patch(
  "/:id/resolve",
  authenticate,
  requireRole(...UPPER_LEVELS),
  validate({ params: queryIdParamSchema, body: resolveQuerySchema }),
  queryController.resolve
);
