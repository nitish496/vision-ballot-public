import { z } from "zod";

// One face-api.js descriptor: exactly 128 finite floats. z.number() alone
// accepts NaN and Infinity, which would poison an averaged reference and
// make every later comparison return NaN (and NaN <= threshold is false, so
// the person could never be verified again) — so they're rejected here.
const descriptorSchema = z
  .array(z.number().finite("Descriptor values must be finite numbers."))
  .length(128, "A face descriptor must be exactly 128 numbers.");

// Up to 5 reference photos per person. More than that stops improving the
// average and just makes the request bigger; one is allowed but gives a
// less robust reference.
const descriptorSetSchema = z
  .array(descriptorSchema)
  .min(1, "At least one reference photo is required.")
  .max(5, "Use at most 5 reference photos per person.");

export const enrollOfficerSchema = z.object({
  username: z.string().trim().min(1, "Officer username is required.").max(100),
  descriptors: descriptorSetSchema,
});

export const enrollVoterSchema = z.object({
  voterId: z.string().trim().min(1, "Voter ID is required.").max(50),
  descriptors: descriptorSetSchema,
});

export const resetEnrollmentSchema = z.object({
  kind: z.enum(["officer", "voter"]),
  label: z.string().trim().min(1, "A username or voter ID is required.").max(100),
});

export const testEnrollmentSchema = z.object({
  kind: z.enum(["officer", "voter"]),
  label: z.string().trim().min(1, "A username or voter ID is required.").max(100),
  descriptor: descriptorSchema,
});
