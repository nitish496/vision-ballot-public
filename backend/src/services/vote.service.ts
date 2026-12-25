import { db } from "../db/client";
import { voteRepository } from "../repositories/vote.repository";
import { voterRepository } from "../repositories/voter.repository";
import { electionRepository } from "../repositories/election.repository";
import { AppError } from "../errors/AppError";
import { auditService } from "./audit.service";
import { candidateService } from "./candidate.service";
import { evmEventService } from "../evm/EVMEventService";
import type { JwtPayload } from "../types/jwt.types";

export interface CastVoteInput {
  electionId: string;
  voterId: string; // the human-readable voterId (e.g. "VG-0001"), not the DB row id
  candidateId: string;
}

// The single place that records a vote. Spec sections 13-15 in one function:
// every check below is mandatory and server-side — nothing here trusts the
// frontend having already validated any of it.
export const voteService = {
  cast(input: CastVoteInput, officer: JwtPayload) {
    // 1. Role: only a Booth Officer reaches this (enforced by route-level
    //    requireRole("BOOTH_OFFICER") before this ever runs).
    if (!officer.boothId) {
      throw AppError.forbidden("Your account is not assigned to a polling booth.");
    }

    // 2. Election must exist and be IN_PROGRESS.
    const election = electionRepository.findById(input.electionId);
    if (!election) throw AppError.notFound("Election not found.");
    if (election.status !== "IN_PROGRESS") {
      throw new AppError("INVALID_ELECTION_STATE", "Voting is only allowed while the election is in progress.");
    }
    if (election.constituencyId !== officer.constituencyId) {
      throw AppError.forbidden("This election is not for your constituency.");
    }

    // 3. Voter must exist, be registered, belong to the officer's own
    //    constituency AND booth, and not have voted yet. The officer's
    //    booth comes from their JWT, never from the request body — a
    //    booth officer can never vote "on behalf of" another booth by
    //    tweaking the payload.
    const voter = voterRepository.findByVoterId(input.voterId);
    if (!voter) throw AppError.validation("Please provide a valid voter ID.");
    if (!voter.registered) throw AppError.forbidden("This voter is not registered.");
    if (voter.constituencyId !== officer.constituencyId || voter.pollingBoothId !== officer.boothId) {
      throw AppError.forbidden("This voter is not assigned to your polling booth.");
    }
    if (voter.hasVoted) {
      auditService.log({
        userId: officer.userId,
        action: "DUPLICATE_VOTE_REJECTED",
        entityType: "Voter",
        entityId: voter.id,
        metadata: { electionId: input.electionId },
      });
      throw new AppError("DUPLICATE_VOTE", "This voter has already cast a vote in this election.");
    }

    // 4. Candidate must exist and belong to this constituency/election.
    const candidate = candidateService.requireValidCandidate(input.candidateId, officer.constituencyId);

    // 5. Application-level duplicate check (defense in depth) — the real
    //    backstop is the DB unique index caught below, but this avoids an
    //    unnecessary transaction attempt in the common case.
    const existingVote = voteRepository.findByElectionAndVoter(election.id, voter.id);
    if (existingVote) {
      auditService.log({
        userId: officer.userId,
        action: "DUPLICATE_VOTE_REJECTED",
        entityType: "Voter",
        entityId: voter.id,
        metadata: { electionId: election.id },
      });
      throw new AppError("DUPLICATE_VOTE", "This voter has already cast a vote in this election.");
    }

    // 6. Record the vote, mark the voter, and write the audit log as one
    //    atomic unit. If anything fails, everything rolls back — never a
    //    vote without a voter-state update, or vice versa (spec section 14).
    try {
      const result = db.transaction((tx) => {
        const vote = voteRepository.create(
          {
            electionId: election.id,
            voterId: voter.id,
            candidateId: candidate.id,
            pollingBoothId: officer.boothId!,
            constituencyId: officer.constituencyId,
          },
          tx
        );

        voterRepository.markVoted(voter.id, tx);

        auditService.log({
          userId: officer.userId,
          action: "VOTE_RECORDED",
          entityType: "Vote",
          entityId: vote.id,
          metadata: { electionId: election.id, boothId: officer.boothId },
          tx,
        });

        return vote;
      });

      const totalVotes = voteRepository.countByElection(election.id);
      const boothVotes = voteRepository.countByElectionAndBooth(election.id, officer.boothId);

      evmEventService.publish({
        type: "VOTE_RECORDED",
        electionId: election.id,
        boothId: officer.boothId,
        timestamp: new Date(),
        statistics: { totalVotes, boothVotes },
      });

      return { success: true as const, voteId: result.id, timestamp: result.timestamp };
    } catch (err: any) {
      // Race condition backstop: two near-simultaneous requests for the
      // same voter both pass the checks above, but the DB unique index on
      // (electionId, voterId) rejects the second insert. Turn that DB-level
      // rejection into the same clean DUPLICATE_VOTE response, never a
      // leaked SQLite error.
      const isUniqueViolation =
        err?.code === "SQLITE_CONSTRAINT_UNIQUE" || /UNIQUE constraint failed/.test(err?.message ?? "");
      if (isUniqueViolation) {
        auditService.log({
          userId: officer.userId,
          action: "DUPLICATE_VOTE_REJECTED",
          entityType: "Voter",
          entityId: voter.id,
          metadata: { electionId: election.id, race: true },
        });
        throw new AppError("DUPLICATE_VOTE", "This voter has already cast a vote in this election.");
      }
      throw err;
    }
  },
};
