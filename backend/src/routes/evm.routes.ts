import { Router } from "express";
import { evmController } from "../controllers/evm.controller";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";
import { requireFaceVerified } from "../middleware/requireFaceVerified.middleware";
import { authenticateDevice } from "../middleware/deviceAuth.middleware";
import { validate } from "../middleware/validate.middleware";
import { armEvmSchema, evmVoteSchema, evmHeartbeatSchema } from "../validators/evm.validators";

export const evmRoutes = Router();

// Officer-facing — same guard chain as casting a vote on the on-screen
// ballot (POST /api/votes): authenticated Booth Officer, face-verified.
evmRoutes.post(
  "/arm",
  authenticate,
  requireRole("BOOTH_OFFICER"),
  requireFaceVerified,
  validate({ body: armEvmSchema }),
  evmController.arm
);

evmRoutes.get("/status", authenticate, requireRole("BOOTH_OFFICER"), evmController.status);

evmRoutes.post("/cancel", authenticate, requireRole("BOOTH_OFFICER"), evmController.cancel);

// Device-facing — the ESP32 calls this directly over WiFi. No JWT: see
// deviceAuth.middleware.ts for why a shared device key is the right (and
// only practical) auth here.
evmRoutes.post("/vote", authenticateDevice, validate({ body: evmVoteSchema }), evmController.vote);
evmRoutes.post("/heartbeat", authenticateDevice, validate({ body: evmHeartbeatSchema }), evmController.heartbeat);
evmRoutes.get("/display-ballot", authenticateDevice, validate({ query: evmHeartbeatSchema }), evmController.displayBallot);
