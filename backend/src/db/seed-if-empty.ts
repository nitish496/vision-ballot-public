// Seed an empty database for development or a deliberately configured hosted demo.
import { db, rawSqlite } from "./client";
import { users } from "./schema";
import { spawnSync } from "child_process";
import path from "path";

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
    console.log("Demo seed skipped. Set ALLOW_DEMO_SEED=true only on a dedicated demo deployment.");
    rawSqlite.close();
    return;
  }
  const existing = db.select().from(users).all();
  if (existing.length > 0) {
    console.log(`Seed skipped: ${existing.length} user(s) already present.`);
    return;
  }
  rawSqlite.close();

  const seedScript = path.join(__dirname, "seed.js");
  const result = spawnSync(process.execPath, [seedScript], { stdio: "inherit" });
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
  }
}

main().catch((err) => {
  console.error("seed-if-empty failed:", err);
  process.exitCode = 1;
});
