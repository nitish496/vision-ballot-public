// Face-descriptor maths. A "descriptor" here is always face-api.js's
// FaceRecognitionNet output: 128 floats describing one face, computed in the
// browser (see frontend/stitch-pages/face/face-core.js). The same model must
// produce both sides of any comparison — descriptors from different models
// are not comparable at all.
//
// Nothing in this file knows about HTTP, the DB, or users; it is pure maths
// so it can be unit-tested directly.
import { faceMatchThreshold } from "../config/env";

// face-api.js recommends euclidean distance with a 0.6 threshold as "the same
// person" for its bundled face_recognition_model. FACE_MATCH_THRESHOLD can
// tighten that per deployment without a code change; this constant stays as
// the documented default and the value the tests pin.
export const FACE_MATCH_DISTANCE_THRESHOLD = 0.6;

export const DESCRIPTOR_LENGTH = 128;

// Two reference photos of the SAME person normally land well inside the match
// threshold. If an administrator accidentally uploads photos of two different
// people under one name, averaging them would create a descriptor that
// matches neither — and, worse, could sit halfway between two real people.
// Enrollment rejects a set whose photos disagree by more than this.
export const ENROLLMENT_CONSISTENCY_LIMIT = 0.55;

export function euclideanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    // Should be unreachable — both sides are validated to length 128 by the
    // Zod schemas — but fail closed (max distance) rather than throw if it
    // ever happens.
    return Infinity;
  }
  let sumSquares = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sumSquares += diff * diff;
  }
  return Math.sqrt(sumSquares);
}

// The live threshold: FACE_MATCH_THRESHOLD if set, else the documented 0.6.
export function matchThreshold(): number {
  return faceMatchThreshold ?? FACE_MATCH_DISTANCE_THRESHOLD;
}

export function isFaceMatch(a: number[], b: number[], threshold = matchThreshold()): boolean {
  return euclideanDistance(a, b) <= threshold;
}

// Mean descriptor across several photos of one person. Averaging a few
// reference photos (different lighting/angle) gives a noticeably more
// forgiving reference than any single photo, which is why enrollment accepts
// more than one.
export function averageDescriptors(descriptors: number[][]): number[] {
  if (descriptors.length === 0) {
    throw new Error("averageDescriptors called with no descriptors");
  }
  const out = new Array<number>(DESCRIPTOR_LENGTH).fill(0);
  for (const d of descriptors) {
    if (d.length !== DESCRIPTOR_LENGTH) {
      throw new Error(`descriptor has length ${d.length}, expected ${DESCRIPTOR_LENGTH}`);
    }
    for (let i = 0; i < DESCRIPTOR_LENGTH; i++) out[i] += d[i];
  }
  for (let i = 0; i < DESCRIPTOR_LENGTH; i++) out[i] /= descriptors.length;
  return out;
}

// Largest distance between any two descriptors in a set — how much the
// supplied reference photos disagree with each other.
export function maxPairwiseDistance(descriptors: number[][]): number {
  let worst = 0;
  for (let i = 0; i < descriptors.length; i++) {
    for (let j = i + 1; j < descriptors.length; j++) {
      const d = euclideanDistance(descriptors[i], descriptors[j]);
      if (d > worst) worst = d;
    }
  }
  return worst;
}

export interface ConsistencyResult {
  consistent: boolean;
  worstDistance: number;
  limit: number;
}

// Do these photos plausibly show one person? A single photo is trivially
// self-consistent (there is nothing to disagree with), which is allowed but
// gives a less robust reference.
export function checkEnrollmentConsistency(
  descriptors: number[][],
  limit = ENROLLMENT_CONSISTENCY_LIMIT
): ConsistencyResult {
  const worstDistance = descriptors.length < 2 ? 0 : maxPairwiseDistance(descriptors);
  return { consistent: worstDistance <= limit, worstDistance, limit };
}
