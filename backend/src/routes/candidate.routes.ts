import { Router } from "express";
import { candidateController } from "../controllers/candidate.controller";
import { authenticate } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { candidateIdParamSchema } from "../validators/candidate.validators";

export const candidateRoutes = Router();

candidateRoutes.get("/", authenticate, candidateController.list);
candidateRoutes.get(
  "/:id",
  authenticate,
  validate({ params: candidateIdParamSchema }),
  candidateController.getById
);
