import { userRepository } from "../repositories/user.repository";
import { voterRepository } from "../repositories/voter.repository";
import { auditService } from "./audit.service";
import { AppError } from "../errors/AppError";
import {
  averageDescriptors,
  checkEnrollmentConsistency,
  euclideanDistance,
  matchThreshold,
} from "../utils/faceMatch";
import type { JwtPayload } from "../types/jwt.types";
import { isStrictFaceMode } from "../config/env";
import type { UserRow } from "../repositories/user.repository";

function assertEnrollmentActor(actor: JwtPayload) {
  if (isStrictFaceMode && (actor.faceVerified !== true ||
      !["ADMIN", "STATE_ADMIN_ELECTION_OFFICER"].includes(actor.role))) {
    throw AppError.forbidden("Face-verified administrative access is required.");
  }
}

function canManageOfficer(actor: JwtPayload, target: UserRow): boolean {
  return actor.role === "STATE_ADMIN_ELECTION_OFFICER" ||
    (actor.role === "ADMIN" && target.role === "BOOTH_OFFICER" &&
      target.id !== actor.userId && Boolean(actor.constituencyId) &&
      target.constituencyId === actor.constituencyId);
}

function assertOfficerScope(actor: JwtPayload, target: UserRow) {
  if (isStrictFaceMode && !canManageOfficer(actor, target)) {
    throw AppError.forbidden("That officer account is outside your enrollment authority.");
  }
}

// Face ENROLLMENT — the step that has to happen before real face
// verification can mean anything.
//
// The problem it solves: verification compares a live camera capture against
// a stored reference. Without enrollment there is no reference, so the old
// prototype let the first capture become the reference ("self-enrollment").
// That is convenient for a demo but it is not identity verification — it
// just trusts whoever sits down first. Here an administrator enrolls each
// person in advance from reference photos, so a live capture is checked
// against a face that was registered deliberately.
//
// Where the descriptors come from: the browser. An admin drops photos into
// the enrollment page, which runs them through the SAME face-api.js model
// used at verification time and posts the resulting 128-float descriptors
// here. Doing it in the browser keeps the model identical on both sides
// (descriptors from different models are not comparable) and means the
// server never needs image-processing libraries.
//
// What is stored: the averaged descriptor ONLY — never the photograph. A
// descriptor is sensitive biometric data even though this table does not
// hold the original picture. Protect storage, access, and retention accordingly.

export interface EnrollmentResult {
  enrolled: true;
  subject: { kind: "officer" | "voter"; id: string; label: string; name: string };
  photosUsed: number;
  // How much the supplied photos disagreed with each other (0 for a single
  // photo). Surfaced so the admin can see whether the reference is a tight
  // one or barely passed.
  agreement: { worstDistance: number; limit: number };
  replacedExisting: boolean;
}

function assertConsistent(descriptors: number[][], label: string) {
  const { consistent, worstDistance, limit } = checkEnrollmentConsistency(descriptors);
  if (!consistent) {
    throw AppError.validation(
      `Those photos don't look like the same person (difference ${worstDistance.toFixed(
        2
      )}, limit ${limit}). Check that every photo you selected for ${label} is of that one person, with a clear, front-facing view.`,
      { worstDistance, limit }
    );
  }
  return worstDistance;
}

export const faceEnrollmentService = {
  // Enroll an officer/admin account by its username. Admin-only at the route
  // layer; the actor is recorded in the audit log.
  enrollOfficer(actor: JwtPayload, username: string, descriptors: number[][]): EnrollmentResult {
    assertEnrollmentActor(actor);
    const user = userRepository.findByUsername(username);
    if (!user) throw AppError.notFound(`No officer account with username "${username}".`);
    assertOfficerScope(actor, user);

    const worstDistance = assertConsistent(descriptors, user.name);
    const averaged = averageDescriptors(descriptors);
    const replacedExisting = Boolean(user.faceDescriptor);

    userRepository.updateFaceDescriptor(user.id, averaged);
    auditService.log({
      userId: actor.userId,
      action: replacedExisting ? "FACE_ENROLLMENT_REPLACED" : "FACE_ENROLLMENT_CREATED",
      entityType: "User",
      entityId: user.id,
    });

    return {
      enrolled: true,
      subject: { kind: "officer", id: user.id, label: user.username, name: user.name },
      photosUsed: descriptors.length,
      agreement: { worstDistance, limit: checkEnrollmentConsistency(descriptors).limit },
      replacedExisting,
    };
  },

  // Enroll a voter by their human-readable voter ID. Scoped to the actor's
  // own constituency — an admin must not be able to enroll a face for a
  // voter in someone else's constituency.
  enrollVoter(actor: JwtPayload, voterId: string, descriptors: number[][]): EnrollmentResult {
    assertEnrollmentActor(actor);
    const voter = voterRepository.findByVoterId(voterId);
    if (!voter) throw AppError.notFound(`No voter found with ID "${voterId}".`);
    if (actor.constituencyId && voter.constituencyId !== actor.constituencyId) {
      throw AppError.forbidden("That voter belongs to a different constituency.");
    }

    const worstDistance = assertConsistent(descriptors, voter.name);
    const averaged = averageDescriptors(descriptors);
    const replacedExisting = Boolean(voter.faceDescriptor);

    voterRepository.updateFaceDescriptor(voter.id, averaged);
    auditService.log({
      userId: actor.userId,
      action: replacedExisting ? "FACE_ENROLLMENT_REPLACED" : "FACE_ENROLLMENT_CREATED",
      entityType: "Voter",
      entityId: voter.id,
    });

    return {
      enrolled: true,
      subject: { kind: "voter", id: voter.id, label: voter.voterId, name: voter.name },
      photosUsed: descriptors.length,
      agreement: { worstDistance, limit: checkEnrollmentConsistency(descriptors).limit },
      replacedExisting,
    };
  },

  // Clear an enrollment so it can be redone (bad lighting, wrong person,
  // a voter whose appearance changed).
  reset(actor: JwtPayload, kind: "officer" | "voter", label: string) {
    assertEnrollmentActor(actor);
    if (kind === "officer") {
      const user = userRepository.findByUsername(label);
      if (!user) throw AppError.notFound(`No officer account with username "${label}".`);
      assertOfficerScope(actor, user);
      userRepository.updateFaceDescriptor(user.id, null);
      auditService.log({
        userId: actor.userId,
        action: "FACE_ENROLLMENT_RESET",
        entityType: "User",
        entityId: user.id,
      });
      return { cleared: true as const, kind, label, name: user.name };
    }

    const voter = voterRepository.findByVoterId(label);
    if (!voter) throw AppError.notFound(`No voter found with ID "${label}".`);
    if (actor.constituencyId && voter.constituencyId !== actor.constituencyId) {
      throw AppError.forbidden("That voter belongs to a different constituency.");
    }
    voterRepository.updateFaceDescriptor(voter.id, null);
    auditService.log({
      userId: actor.userId,
      action: "FACE_ENROLLMENT_RESET",
      entityType: "Voter",
      entityId: voter.id,
    });
    return { cleared: true as const, kind, label, name: voter.name };
  },

  // Who still needs enrolling. This is the page an admin works from, so it
  // lists names and enrolled/not — never descriptors, which are biometric
  // data with no business leaving the server.
  status(actor: JwtPayload) {
    assertEnrollmentActor(actor);
    const officers = userRepository.listAll()
      .filter((u) => !isStrictFaceMode || canManageOfficer(actor, u)).map((u) => ({
      kind: "officer" as const,
      label: u.username,
      name: u.name,
      role: u.role,
      enrolled: Boolean(u.faceDescriptor),
    }));

    const voterRows = actor.constituencyId
      ? voterRepository.listByConstituency(actor.constituencyId)
      : [];
    const voters = voterRows.map((v) => ({
      kind: "voter" as const,
      label: v.voterId,
      name: v.name,
      registered: v.registered,
      enrolled: Boolean(v.faceDescriptor),
    }));

    return {
      threshold: matchThreshold(),
      officers: {
        total: officers.length,
        enrolled: officers.filter((o) => o.enrolled).length,
        people: officers,
      },
      voters: {
        total: voters.length,
        enrolled: voters.filter((v) => v.enrolled).length,
        people: voters,
      },
    };
  },

  // A dry-run comparison: how close is this capture to what's on file for
  // this person? Used by the enrollment page's "test it" button so an admin
  // can confirm an enrollment actually works before the polling day, instead
  // of finding out at the booth. Never issues a token and never changes
  // stored data.
  test(actor: JwtPayload, kind: "officer" | "voter", label: string, descriptor: number[]) {
    assertEnrollmentActor(actor);
    let storedRaw: string | null;
    let name: string;

    if (kind === "officer") {
      const user = userRepository.findByUsername(label);
      if (!user) throw AppError.notFound(`No officer account with username "${label}".`);
      assertOfficerScope(actor, user);
      storedRaw = user.faceDescriptor;
      name = user.name;
    } else {
      const voter = voterRepository.findByVoterId(label);
      if (!voter) throw AppError.notFound(`No voter found with ID "${label}".`);
      if (actor.constituencyId && voter.constituencyId !== actor.constituencyId) {
        throw AppError.forbidden("That voter belongs to a different constituency.");
      }
      storedRaw = voter.faceDescriptor;
      name = voter.name;
    }

    if (!storedRaw) {
      return { enrolled: false as const, name, message: `${name} has no face enrolled yet.` };
    }

    const stored: number[] = JSON.parse(storedRaw);
    const distance = euclideanDistance(descriptor, stored);
    const threshold = matchThreshold();
    return {
      enrolled: true as const,
      name,
      distance: Number(distance.toFixed(4)),
      threshold,
      matched: distance <= threshold,
    };
  },
};
