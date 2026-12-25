import { createHash } from "crypto";
import type { JwtPayload } from "../types/jwt.types";

// A short-lived server-side handoff from camera check-in to hardware arming.
// Store a reference fingerprint, never the live biometric capture.
const TTL_MS = 120_000;
const proofs = new Map<string, { reference: string; expiresAt: number }>();
const key = (officer: JwtPayload, voterId: string) =>
  JSON.stringify([officer.userId, officer.constituencyId, officer.boothId, voterId]);
const fingerprint = (reference: string) => createHash("sha256").update(reference).digest("hex");

export const voterFaceProofService = {
  issue(officer: JwtPayload, voterId: string, reference: string) {
    const now = Date.now();
    for (const [id, proof] of proofs) if (proof.expiresAt <= now) proofs.delete(id);
    proofs.set(key(officer, voterId), { reference: fingerprint(reference), expiresAt: now + TTL_MS });
  },
  valid(officer: JwtPayload, voterId: string, reference: string | null): boolean {
    const id = key(officer, voterId);
    const proof = proofs.get(id);
    if (!proof || proof.expiresAt <= Date.now() || !reference || proof.reference !== fingerprint(reference)) {
      proofs.delete(id);
      return false;
    }
    return true;
  },
  clear(officer: JwtPayload, voterId: string) {
    proofs.delete(key(officer, voterId));
  },
};
