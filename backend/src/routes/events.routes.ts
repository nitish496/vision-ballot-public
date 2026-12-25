import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { streamEvents } from "../events/sse.service";

export const eventsRoutes = Router();

// Authenticated SSE stream — any logged-in role can watch live vote counts,
// but the payloads (see EVMEventService) never carry voter identity, so
// there's no additional per-role filtering needed here.
eventsRoutes.get("/", authenticate, streamEvents);
