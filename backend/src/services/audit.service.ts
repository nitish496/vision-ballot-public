import { auditLogRepository } from "../repositories/auditLog.repository";
import type { Transaction } from "../repositories/tx";

// Action names kept as a closed set so every call site and every reader of
// the audit log (admin dashboard, future review) agrees on the vocabulary —
// see spec section 25 for the mandatory list.
export type AuditAction =
  | "LOGIN_SUCCESS"
  | "LOGIN_FAILURE"
  | "FACE_VERIFICATION_SUCCESS"
  | "FACE_VERIFICATION_FAILURE"
  | "FACE_PRESENCE_CHECK"
  // Real camera-based face matching (see faceVerification.service.ts) —
  // additions to spec section 25's list, not replacements for it.
  | "FACE_ENROLLMENT_SUCCESS"
  | "FACE_ENROLLMENT_RESET"
  // Administrator-driven enrollment from reference photos (see
  // faceEnrollment.service.ts) — CREATED for a first enrollment, REPLACED
  // when an existing reference is overwritten, so the log shows whose face
  // was registered by whom and when.
  | "FACE_ENROLLMENT_CREATED"
  | "FACE_ENROLLMENT_REPLACED"
  // A voter's live capture checked against their enrolled reference at the
  // booth (FACE_MODE=strict).
  | "VOTER_FACE_MATCH"
  | "VOTER_FACE_MISMATCH"
  | "VOTER_FACE_NOT_ENROLLED"
  | "ELECTION_STARTED"
  | "ELECTION_CLOSED"
  | "VOTE_RECORDED"
  | "DUPLICATE_VOTE_REJECTED"
  | "QUERY_CREATED"
  | "QUERY_FORWARDED"
  | "QUERY_ESCALATED_TO_TECH"
  | "QUERY_RESOLVED";

interface LogInput {
  userId?: string | null;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  // Plain-data metadata only — never a password, token, or biometric image.
  metadata?: Record<string, unknown>;
  tx?: Transaction;
}

export const auditService = {
  log({ userId, action, entityType, entityId, metadata, tx }: LogInput) {
    auditLogRepository.create(
      {
        userId: userId ?? null,
        action,
        entityType,
        entityId: entityId ?? null,
        metadata: metadata ? JSON.stringify(metadata) : null,
      },
      tx
    );
  },
};
