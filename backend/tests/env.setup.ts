// Runs once per test file, before any application module is imported —
// this is what lets each test file get its own isolated SQLite file
// instead of colliding with dev.db or with each other.
import path from "path";
import fs from "fs";
import crypto from "crypto";

const dbFile = path.join(__dirname, `.tmp-test-${crypto.randomBytes(6).toString("hex")}.db`);

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = `file:${dbFile}`;
process.env.JWT_SECRET = "test-secret-at-least-32-characters-long-for-hs256";
process.env.JWT_EXPIRES_IN = "1h";
process.env.CORS_ORIGIN = "http://localhost:3000";
process.env.PORT = "5099";
// Legacy suites explicitly exercise the simulated demo baseline. Strict-mode
// suites override this before importing application modules.
process.env.FACE_MODE = "simulated";
process.env.LOCAL_PASSWORD_PREVIEW = "false";

// Clean up leftover files from a previous crashed run, if any.
for (const ext of ["", "-shm", "-wal"]) {
  const f = dbFile + ext;
  if (fs.existsSync(f)) fs.unlinkSync(f);
}

(global as any).__TEST_DB_FILE__ = dbFile;
