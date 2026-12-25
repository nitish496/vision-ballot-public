import { z } from "zod";

export const verifyVoterSchema = z.object({
  voterId: z.string().trim().min(1, "Voter ID is required.").max(50),
  // Requests the server's scoped proof; this flag alone never grants access.
  useRecentVerification: z.boolean().optional(),
  // A live face capture from the booth camera: exactly 128 finite floats from
  // face-api.js. Optional on the wire so the existing demo flow (ID only)
  // keeps working; FACE_MODE=strict is what makes it effectively required,
  // and voter.service.ts refuses the verification without it there.
  // .finite() matters — NaN/Infinity would make every distance comparison
  // NaN, and NaN <= threshold is false, so a poisoned value could never
  // match anything again.
  descriptor: z
    .array(z.number().finite("Descriptor values must be finite numbers."))
    .length(128, "A face descriptor must be exactly 128 numbers.")
    .optional(),
});

export const boothRollQuerySchema = z.object({
  // Optional filter on voter ID or name, so a real-sized roll stays usable.
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().positive().max(200).default(50),
});
