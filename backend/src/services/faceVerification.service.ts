import { userRepository } from "../repositories/user.repository";
import { auditService } from "./audit.service";
import { AppError } from "../errors/AppError";
import { signToken } from "../utils/jwt";
import { euclideanDistance, isFaceMatch, matchThreshold } from "../utils/faceMatch";
import { isStrictFaceMode } from "../config/env";
import type { JwtPayload } from "../types/jwt.types";

// FACE_MODE defaults to "strict": a live descriptor must match an existing
// administrator-provisioned enrollment. Missing enrollments and captures
// without descriptors fail closed; strict mode never self-enrolls.
//
// The opt-in "simulated" mode is for prototype/demo use only. It can verify
// against the account's demo reference and permits a first camera capture to
// become the reference. This is not identity verification. FORCE_FAIL and
// RESET_FACE are simulation-only controls; strict mode rejects RESET_FACE.
export const faceVerificationService = {
  // `session` is the caller's current JWT payload — on success we re-sign a
  // token carrying faceVerified: true so the actually-enforced gate
  // (middleware/requireFaceVerified.middleware.ts) has something to check.
  // The original login token never carries this claim; only a real pass
  // through this endpoint can produce one.
  verify(
    session: JwtPayload,
    attempt?: string,
    descriptor?: number[],
    presence?: { consent?: boolean; presenceDetected?: boolean }
  ) {
    const user = userRepository.findById(session.userId);
    if (!user) throw AppError.notFound("User not found.");

    // Staff sign-in's opted-in camera step checks only that a face is visible
    // in the browser. The account is authenticated by its password; this is
    // deliberately not an identity match or a liveness check. Do not store or
    // compare biometric descriptors on this path.
    if (presence?.presenceDetected) {
      if (presence.consent !== true) {
        return { verified: false as const, message: "Consent is required for the camera face-presence check." };
      }
      auditService.log({
        userId: user.id,
        action: "FACE_PRESENCE_CHECK",
        entityType: "User",
        entityId: user.id,
        metadata: { consentGiven: true, identityMatched: false, cameraImageStored: false },
      });
      const token = signToken({
        userId: session.userId,
        role: session.role,
        constituencyId: session.constituencyId,
        boothId: session.boothId,
        districtId: session.districtId,
        faceVerified: true,
      });
      return {
        verified: true as const,
        message: "Face detected. Account access is based on your password; this is not identity verification.",
        token,
      };
    }

    if (attempt === "RESET_FACE") {
      if (isStrictFaceMode) {
        throw AppError.forbidden("Face enrollment can only be reset through authorized enrollment management.");
      }
      userRepository.updateFaceDescriptor(user.id, null);
      auditService.log({
        userId: user.id,
        action: "FACE_ENROLLMENT_RESET",
        entityType: "User",
        entityId: user.id,
      });
      return {
        verified: false as const,
        message: "Face enrollment cleared. Look at the camera again to re-enroll.",
      };
    }

    const forced = attempt === "FORCE_FAIL";
    let verified: boolean;
    let enrolled = false;

    let distance: number | undefined;

    if (descriptor) {
      // Real path: camera attached.
      const storedRaw = user.faceDescriptor;
      if (!storedRaw) {
        if (isStrictFaceMode) {
          // The real feature: a face nobody registered is not an identity.
          // Self-enrolling here would mean the first person to sit at the
          // camera silently becomes this officer's reference face, which is
          // exactly the hole enrollment exists to close. Refuse, and say
          // what has to happen instead.
          auditService.log({
            userId: user.id,
            action: "FACE_VERIFICATION_FAILURE",
            entityType: "User",
            entityId: user.id,
          });
          return {
            verified: false as const,
            message:
              "No face is enrolled for this account yet. An administrator needs to enroll your reference photo before you can sign in with the camera.",
          };
        }
        // Prototype/demo mode only — first capture becomes the reference so
        // a demo with no pre-registered photos can still be walked through.
        userRepository.updateFaceDescriptor(user.id, descriptor);
        verified = !forced;
        enrolled = true;
      } else {
        const stored: number[] = JSON.parse(storedRaw);
        distance = euclideanDistance(descriptor, stored);
        verified = !forced && distance <= matchThreshold();
      }
    } else if (isStrictFaceMode) {
      // Strict mode has no simulated path at all: without a live capture
      // there is nothing to verify, so it fails closed instead of passing
      // on the strength of a demo flag.
      auditService.log({
        userId: user.id,
        action: "FACE_VERIFICATION_FAILURE",
        entityType: "User",
        entityId: user.id,
      });
      return {
        verified: false as const,
        message:
          "A live camera check is required to sign in. Please allow camera access and try again.",
      };
    } else {
      // Simulated path: no camera attached.
      const hasReference = Boolean(user.faceReferenceImage);
      verified = hasReference && !forced;
    }

    auditService.log({
      userId: user.id,
      action: verified
        ? enrolled
          ? "FACE_ENROLLMENT_SUCCESS"
          : "FACE_VERIFICATION_SUCCESS"
        : "FACE_VERIFICATION_FAILURE",
      entityType: "User",
      entityId: user.id,
      // How close the live capture was to the stored reference. A plain
      // number, not biometric data, and the only way to tell later whether a
      // failed sign-in was a near miss (bad lighting, threshold too tight) or
      // a different person entirely. Never returned to the client: the
      // distance is precise feedback an attacker could use to tune a spoof
      // towards someone else's face.
      metadata: distance === undefined ? undefined : { distance: Number(distance.toFixed(4)) },
    });

    if (!verified) {
      return {
        verified: false as const,
        message: descriptor
          ? "That face didn't match our records for this account. Try again, or ask an administrator to reset your enrollment."
          : "We couldn't verify your face. Please try again.",
      };
    }

    // Deliberately NOT `{ ...session, faceVerified: true }` — `session` is a
    // decoded JWT, so it also carries `iat`/`exp` from the original token.
    // jsonwebtoken refuses to sign when the payload already has `exp` and
    // `expiresIn` is also passed, so only the real payload fields are
    // picked out here.
    const token = signToken({
      userId: session.userId,
      role: session.role,
      constituencyId: session.constituencyId,
      boothId: session.boothId,
      districtId: session.districtId,
      faceVerified: true,
    });
    return {
      verified: true as const,
      message: enrolled ? "Face enrolled and verified." : "Face verification successful.",
      // The client must swap in this token for subsequent requests —
      // the old one still works for browsing but will be rejected by any
      // route behind requireFaceVerified.
      token,
    };
  },
};
