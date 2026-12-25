// Physical database housekeeping — reclaims space left by deleted/updated
// rows (SQLite doesn't do this automatically) and refreshes the query
// planner's statistics. Safe to run any time; takes an exclusive lock
// briefly, so don't run it against a database a live server is using under
// heavy load.
import fs from "fs";
import { rawSqlite } from "./client";

const before = fs.statSync((rawSqlite as any).name).size;

rawSqlite.pragma("optimize");
rawSqlite.exec("VACUUM");
rawSqlite.exec("ANALYZE");

const after = fs.statSync((rawSqlite as any).name).size;

console.log(`Vacuumed. File size: ${before} -> ${after} bytes (${before - after >= 0 ? "-" : "+"}${Math.abs(before - after)} bytes).`);

rawSqlite.close();
