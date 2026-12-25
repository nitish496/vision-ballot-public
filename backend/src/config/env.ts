import "dotenv/config";
import { z } from "zod";

// Fail fast and loud if required config is missing — a silently-undefined
// JWT_SECRET is the kind of thing that should never reach runtime.
const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  // 32 chars is the practical floor for HS256 — anything shorter is brute-forceable
  // offline. A weak-but-present secret used to sail through this check silently;
  // now a short/placeholder value fails startup loudly instead of shipping.
  JWT_SECRET: z
    .string()
    .min(32, "JWT_SECRET must be at least 32 characters — generate one with `openssl rand -hex 32`"),
  // Must be a form jsonwebtoken accepts ("8h", "30m", "7d", or raw seconds).
  // Validating the shape here turns a config typo into a startup error with
  // a clear message, instead of every login failing with an opaque 500.
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^\d+(\.\d+)?\s*(ms|s|m|h|d|w|y)?$/i, 'JWT_EXPIRES_IN must look like "8h", "30m", "7d", or a number of seconds')
    .default("8h"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  // Explicit opt-in to expose ONLY the /dev/election/reset endpoint in
  // production. Everything else under /dev (e.g. the EVM-vote simulator)
  // stays non-prod-only regardless of this flag — see routes/index.ts and
  // services/devReset.service.ts for the full reasoning.
  ALLOW_DEMO_RESET: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  // How face verification behaves. See services/faceVerification.service.ts.
  //
  //   "simulated" (default) — the prototype behaviour the demo build uses.
  //     Officers are matched against an on-file demo reference flag, and the
  //     first real camera capture self-enrolls. Convenient, but it is NOT
  //     identity verification and must never be presented as such.
  //
  //   "strict" — the real feature. Nothing self-enrolls: an officer or voter
  //     must already have a descriptor enrolled from reference photos by an
  //     administrator, and a live capture is compared against it. A person
  //     with no enrollment is refused with a clear reason instead of being
  //     silently let through.
  FACE_MODE: z.enum(["simulated", "strict"]).default("strict"),
  // Explicit local evaluation escape hatch. It grants only unverified GET
  // requests and is ignored in production; server.ts also binds loopback.
  LOCAL_PASSWORD_PREVIEW: z.string().optional().transform((v) => v === "true"),
  // Euclidean-distance ceiling for "same person". face-api.js recommends 0.6
  // for its bundled recognition model; lower is stricter (fewer false
  // accepts, more false rejects). Exposed so a deployment can tighten it
  // without a code change after testing against real photos.
  FACE_MATCH_THRESHOLD: z.coerce.number().positive().max(2).default(0.6),
  // Shared secret the physical ESP32 EVM sends on every hardware-vote
  // request (see middleware/deviceAuth.middleware.ts). This is deliberately
  // NOT a JWT — the device can't do a login flow — so it must be kept only
  // on the backend and flashed into the ESP32 firmware, never exposed to
  // the browser. The default is fine for local/dev use only; a real
  // deployment must set a real secret.
  EVM_DEVICE_KEY: z.string().min(8).default("dev-evm-key-change-me"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  throw new Error("Invalid environment configuration — check .env against .env.example");
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
export const isDev = env.NODE_ENV === "development";
export const isTest = env.NODE_ENV === "test";
export const allowDemoReset = env.ALLOW_DEMO_RESET;
export const faceMode = env.FACE_MODE;
export const isStrictFaceMode = env.FACE_MODE === "strict";
export const isLocalPasswordPreview = env.LOCAL_PASSWORD_PREVIEW && !isProd;
export const faceMatchThreshold = env.FACE_MATCH_THRESHOLD;
export const evmDeviceKey = env.EVM_DEVICE_KEY;

// CORS_ORIGIN can be a single origin or a comma-separated list (e.g. the
// production frontend domain plus a staging one). Local dev/testing origins
// (localhost / 127.0.0.1, any port) are always allowed on top of this list —
// see app.ts — so this only needs to name the real deployed frontend(s).
export const corsOrigins = env.CORS_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean);
