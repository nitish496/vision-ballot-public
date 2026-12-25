import { z } from "zod";

// .max() on every string, per CONVENTIONS.md — an attacker (or a stray
// emoji-filled paste) sending a 5MB username must not reach bcrypt or the DB.
export const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required.").max(100),
  password: z.string().min(1, "Password is required.").max(200),
});

// A live face descriptor from face-api.js's FaceRecognitionNet, computed
// client-side from the camera feed: always exactly 128 32-bit floats.
const faceDescriptorSchema = z.array(z.number().finite()).length(128);

export const faceVerifySchema = z.object({
  // Demo/prototype attempt token — see faceVerification.service.ts.
  // "FORCE_FAIL" forces the simulated failure branch; "RESET_FACE" clears
  // a previously-enrolled camera descriptor so the next capture re-enrolls.
  attempt: z.string().max(500).optional(),
  // Present only when a real camera captured a live frame. Omitted entirely
  // when no camera is attached, which keeps the old simulated check working
  // unchanged.
  descriptor: faceDescriptorSchema.optional(),
  // Explicit opt-in to the local-only face-presence step used by staff login.
  consent: z.literal(true),
  presenceDetected: z.literal(true).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
