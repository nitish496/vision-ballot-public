import { voterRepository } from "../repositories/voter.repository";
import { AppError } from "../errors/AppError";
import { auditService } from "./audit.service";
import { euclideanDistance, matchThreshold } from "../utils/faceMatch";
import { isStrictFaceMode } from "../config/env";
import type { JwtPayload } from "../types/jwt.types";
import { voterFaceProofService } from "./voterFaceProof.service";

// Everything a booth officer needs to know before letting a voter proceed,
// and nothing more — spec section 11 lists exactly these fields as the
// response shape and explicitly says "do not expose unnecessary database
// fields" (faceReferenceImage, internal ids, etc. never leave this layer).
export interface VoterEligibility {
  eligible: boolean;
  reason?:
    | "NOT_FOUND"
    | "NOT_REGISTERED"
    | "WRONG_CONSTITUENCY"
    | "WRONG_BOOTH"
    | "ALREADY_VOTED"
    | "FACE_NOT_ENROLLED"
    | "FACE_MISMATCH"
    | "FACE_REQUIRED";
  message?: string;
  // Present whenever a live face capture was involved. `checked: false` means
  // no capture was supplied (only possible outside FACE_MODE=strict), so the
  // officer can see at a glance that this voter passed on ID alone. The
  // distance itself is deliberately NOT included — precise closeness feedback
  // is what an attacker would use to tune a spoof towards a real voter.
  faceCheck?: { checked: boolean; matched?: boolean };
  voter?: {
    voterId: string;
    name: string;
    age: number;
    constituencyId: string;
    pollingBoothId: string;
    hasVoted: boolean;
  };
}

export const voterService = {
  // officer: the authenticated Booth Officer's JWT payload. Verification is
  // always scoped to *their* booth/constituency — a voter ID alone is never
  // enough, matching spec section 11's checks 3 and 4.
  // `descriptor` is a live face capture from the booth camera (128 floats
  // from face-api.js, computed in the browser). In FACE_MODE=strict it is
  // mandatory and is matched against the reference an administrator enrolled
  // for this voter — this is what makes "one person, one vote" a real check
  // rather than a claim about the voter ID slip they are holding. Outside
  // strict mode it stays optional so the existing demo flow is unchanged.
  verify(voterId: string, officer: JwtPayload, descriptor?: number[], useRecentVerification = false): VoterEligibility {
    const voter = voterRepository.findByVoterId(voterId);

    if (!voter) {
      return { eligible: false, reason: "NOT_FOUND", message: "No voter found with this ID." };
    }
    if (!voter.registered) {
      return { eligible: false, reason: "NOT_REGISTERED", message: "This voter is not registered." };
    }
    if (voter.constituencyId !== officer.constituencyId) {
      return {
        eligible: false,
        reason: "WRONG_CONSTITUENCY",
        message: "This voter does not belong to your constituency.",
      };
    }
    if (voter.pollingBoothId !== officer.boothId) {
      return {
        eligible: false,
        reason: "WRONG_BOOTH",
        message: "This voter is not assigned to your polling booth.",
      };
    }
    if (voter.hasVoted) {
      return {
        eligible: false,
        reason: "ALREADY_VOTED",
        message: "This voter has already cast a vote in this election.",
      };
    }

    // ---- Face check -------------------------------------------------
    // Runs only after every ID-based check above has passed, so a face is
    // never compared for someone who was going to be turned away anyway.
    const voterSummary = {
      voterId: voter.voterId,
      name: voter.name,
      age: voter.age,
      constituencyId: voter.constituencyId,
      pollingBoothId: voter.pollingBoothId,
      hasVoted: voter.hasVoted,
    };

    if (descriptor) {
      if (!voter.faceDescriptor) {
        voterFaceProofService.clear(officer, voter.id);
        auditService.log({
          userId: officer.userId,
          action: "VOTER_FACE_NOT_ENROLLED",
          entityType: "Voter",
          entityId: voter.id,
        });
        return {
          eligible: false,
          reason: "FACE_NOT_ENROLLED",
          message: `${voter.name} has no face on record, so their identity can't be confirmed by camera. An administrator must enroll them first.`,
          faceCheck: { checked: true, matched: false },
          voter: voterSummary,
        };
      }

      const stored: number[] = JSON.parse(voter.faceDescriptor);
      const distance = euclideanDistance(descriptor, stored);
      const matched = distance <= matchThreshold();

      auditService.log({
        userId: officer.userId,
        action: matched ? "VOTER_FACE_MATCH" : "VOTER_FACE_MISMATCH",
        entityType: "Voter",
        entityId: voter.id,
        metadata: { distance: Number(distance.toFixed(4)) },
      });

      if (!matched) {
        voterFaceProofService.clear(officer, voter.id);
        return {
          eligible: false,
          reason: "FACE_MISMATCH",
          message:
            "The person at the camera doesn't match the photo on record for this voter ID. Check the voter's ID, or re-try with a clear, front-facing view.",
          faceCheck: { checked: true, matched: false },
          voter: voterSummary,
        };
      }

      voterFaceProofService.issue(officer, voter.id, voter.faceDescriptor);
      return { eligible: true, faceCheck: { checked: true, matched: true }, voter: voterSummary };
    }

    if (isStrictFaceMode) {
      if (useRecentVerification && voterFaceProofService.valid(officer, voter.id, voter.faceDescriptor)) {
        return { eligible: true, faceCheck: { checked: true, matched: true }, voter: voterSummary };
      }
      // No capture supplied. Strict mode fails closed rather than falling
      // back to "the voter ID looked fine".
      return {
        eligible: false,
        reason: "FACE_REQUIRED",
        message:
          "A live camera check is required before this voter can proceed. Please allow camera access at the booth terminal and try again.",
        faceCheck: { checked: false },
        voter: voterSummary,
      };
    }

    return { eligible: true, faceCheck: { checked: false }, voter: voterSummary };
  },

  // The officer's own booth roll — the list of people who may vote here.
  //
  // A booth officer legitimately holds the roll for their own booth; that is
  // the job. It is still scoped hard to their booth from the JWT, never a
  // client-supplied id, and it returns the same narrow fields as verify():
  // no internal row ids, no face descriptor, no reference image.
  //
  // It also makes the demo walkable: without it, an operator has to already
  // know which voter IDs exist AND which of them belong to this particular
  // booth, and typing one from the booth next door returns "not assigned to
  // your polling booth", which reads like a bug rather than the correct
  // answer it is.
  boothRoll(officer: JwtPayload, search?: string, limit = 50) {
    if (!officer.boothId) {
      throw AppError.forbidden("Your account is not assigned to a polling booth.");
    }
    const term = (search || "").trim().toLowerCase();
    const rows = voterRepository
      .listByBooth(officer.boothId)
      .filter((v) =>
        !term || v.voterId.toLowerCase().includes(term) || v.name.toLowerCase().includes(term)
      )
      .sort((a, b) => a.voterId.localeCompare(b.voterId));

    return {
      total: rows.length,
      voters: rows.slice(0, limit).map((v) => ({
        voterId: v.voterId,
        name: v.name,
        age: v.age,
        registered: v.registered,
        hasVoted: v.hasVoted,
        faceEnrolled: Boolean(v.faceDescriptor),
      })),
    };
  },

  getByVoterIdOrThrow(voterId: string) {
    const voter = voterRepository.findByVoterId(voterId);
    if (!voter) throw AppError.notFound("Voter not found.");
    return voter;
  },
};
