import { Router } from "express";
import { authController } from "../controllers/auth.controller";
import { authenticate } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { loginRateLimiter } from "../middleware/rateLimit.middleware";
import { loginSchema, faceVerifySchema } from "../validators/auth.validators";
import { faceMode, isLocalPasswordPreview, isStrictFaceMode } from "../config/env";

export const authRoutes = Router();

// Public capability metadata only; never expose account/enrollment details.
authRoutes.get("/config", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ success: true, data: { faceMode, enrollmentRequired: isStrictFaceMode, localPasswordPreview: isLocalPasswordPreview } });
});

authRoutes.post("/login", loginRateLimiter, validate({ body: loginSchema }), authController.login);
authRoutes.post(
  "/face-verify",
  authenticate,
  loginRateLimiter,
  validate({ body: faceVerifySchema }),
  authController.faceVerify
);
