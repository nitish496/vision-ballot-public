import { voteService, type CastVoteInput } from "../services/vote.service";
import type { JwtPayload } from "../types/jwt.types";

// The one entry point a hardware event (real or simulated) uses to reach
// the same validated, transactional vote-recording path a normal API
// request goes through — there is no separate "hardware" code path that
// skips eligibility checks. A future SerialEVMAdapter would parse a
// hardware message into { electionId, voterId, candidateId } and an
// operator identity, then call this exact function.
export const voteEventHandler = {
  handleHardwareVote(input: CastVoteInput, operator: JwtPayload) {
    return voteService.cast(input, operator);
  },
};
