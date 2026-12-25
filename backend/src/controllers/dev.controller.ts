import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { created } from "../utils/apiResponse";
import { voteEventHandler } from "../evm/VoteEventHandler";
import { devResetService } from "../services/devReset.service";
import { ok } from "../utils/apiResponse";
import { AppError } from "../errors/AppError";

// DEV ONLY — simulates a physical EVM sending a vote event, so the full
// pipeline (validation -> transaction -> events) can be exercised without
// real hardware. Still authenticated as a Booth Officer and still goes
// through every eligibility check vote.service.cast performs — this is not
// a bypass, just a stand-in for the missing serial-port message. Mounted
// only when NODE_ENV !== "production" (see routes/dev.routes.ts / app.ts).
export const devController = {
  simulateEvmVote: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const result = voteEventHandler.handleHardwareVote(req.body, req.user);
    return created(res, result);
  }),

  // DEV ONLY — clears votes and puts the election back to NOT_STARTED so the
  // demo can be run again without a terminal DB reset. See devReset.service.ts.
  resetElection: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    return ok(res, devResetService.resetElection(req.user.constituencyId));
  }),
};
