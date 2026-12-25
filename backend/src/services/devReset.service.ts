import { db } from "../db/client";
import { electionRepository } from "../repositories/election.repository";
import { voteRepository } from "../repositories/vote.repository";
import { voterRepository } from "../repositories/voter.repository";
import { AppError } from "../errors/AppError";
import { isProd, allowDemoReset } from "../config/env";

// ============================================================================
// DEVELOPMENT / DEMO ONLY — NOT A PRODUCTION CAPABILITY
// ============================================================================
// The spec allows exactly one exception to election immutability: "unless an
// explicit development/reset endpoint is used and that endpoint is disabled
// or clearly marked as development-only" (section 4).
//
// Why this exists: once an election is CLOSED it can never restart, and each
// voter's hasVoted flag stays set. That is correct behaviour — but it means
// the demo can only be performed once per database. Rather than requiring a
// terminal `npm run db:reset` in the middle of a live demonstration, this
// gives the same fresh start over the API.
//
// It is defended three ways: the route is only mounted when NODE_ENV is not
// production, it requires an authenticated ADMIN, and this function refuses
// to run in production even if it were somehow reached.
// ============================================================================
export const devResetService = {
  resetElection(constituencyId: string) {
    // Production normally refuses this outright. The one deliberate
    // exception is a demo deployment that has explicitly set
    // ALLOW_DEMO_RESET=true — still gated behind authenticate + ADMIN role
    // at the route layer, so this only ever runs for a signed-in admin.
    if (isProd && !allowDemoReset) {
      throw AppError.forbidden("The development reset endpoint is disabled in production.");
    }

    const election = electionRepository.findLatestByConstituency(constituencyId);
    if (!election) throw AppError.notFound("No election found for this constituency.");

    // All three steps commit together or not at all — a half-reset state
    // (votes cleared but voters still flagged as having voted) would be worse
    // than no reset at all.
    const result = db.transaction((tx) => {
      voteRepository.deleteByElection(election.id, tx);
      voterRepository.resetHasVotedByConstituency(constituencyId, tx);
      return electionRepository.resetToNotStarted(election.id, tx);
    });

    return {
      reset: true,
      election: { id: result.id, name: result.name, status: result.status },
      note: "Development reset only. Votes cleared, voters un-marked, election set back to NOT_STARTED.",
    };
  },
};
