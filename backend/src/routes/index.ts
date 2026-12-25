import { Router } from "express";
import { authRoutes } from "./auth.routes";
import { electionRoutes } from "./election.routes";
import { voterRoutes } from "./voter.routes";
import { candidateRoutes } from "./candidate.routes";
import { voteRoutes } from "./vote.routes";
import { dashboardRoutes } from "./dashboard.routes";
import { queryRoutes } from "./query.routes";
import { resultsRoutes } from "./results.routes";
import { eventsRoutes } from "./events.routes";
import { enrollmentRoutes } from "./enrollment.routes";
import { evmRoutes } from "./evm.routes";
import { devRoutes } from "./dev.routes";
import { demoResetRoutes } from "./demoReset.routes";
import { dashboardController } from "../controllers/dashboard.controller";
import { authenticate } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/rbac.middleware";
import { isProd, allowDemoReset, isStrictFaceMode } from "../config/env";

export const apiRouter = Router();

apiRouter.use("/auth", authRoutes);
apiRouter.use("/election", electionRoutes);
apiRouter.use("/voters", voterRoutes);
apiRouter.use("/candidates", candidateRoutes);
apiRouter.use("/votes", voteRoutes);
apiRouter.use("/dashboard", dashboardRoutes);
apiRouter.use("/queries", queryRoutes);
apiRouter.use("/results", resultsRoutes);
apiRouter.use("/events", eventsRoutes);
// Face enrollment from reference photos. Strict mode permits face-verified
// ADMIN and STATE_ADMIN_ELECTION_OFFICER actors with service-level scope
// checks; simulated mode restricts enrollment to ADMIN. See the service.
apiRouter.use("/enrollment", enrollmentRoutes);
// Hardware EVM: officer-side arm/status/cancel plus the device-facing
// /evm/vote the ESP32 calls directly (see routes/evm.routes.ts).
apiRouter.use("/evm", evmRoutes);

// Spec sections 18/19 also name these as standalone paths, aliasing the
// same handlers mounted above under /dashboard/admin and /dashboard/booth.
apiRouter.get("/admin/dashboard", authenticate, requireRole("ADMIN"), dashboardController.admin);
apiRouter.get("/booth/dashboard", authenticate, requireRole("BOOTH_OFFICER"), dashboardController.booth);

// DEV ONLY — never mounted in production, per spec section 26.
if (!isProd && !isStrictFaceMode) {
  apiRouter.use("/dev", devRoutes);
}

// The one exception: /dev/election/reset also mounts in production, but
// only on a deployment that has explicitly set ALLOW_DEMO_RESET=true. In
// non-prod this duplicates a route devRoutes already serves, which Express
// is fine with — same handler, same auth, no behavior change there.
if (!isStrictFaceMode && (!isProd || allowDemoReset)) {
  apiRouter.use("/dev", demoResetRoutes);
}
