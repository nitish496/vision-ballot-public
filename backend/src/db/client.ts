import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { env } from "../config/env";

// DATABASE_URL follows the "file:./dev.db" convention from the spec;
// strip the "file:" prefix since better-sqlite3 takes a plain path.
const dbPath = env.DATABASE_URL.replace(/^file:/, "");

const sqlite = new Database(dbPath);

// SQLite does not enforce foreign keys unless explicitly turned on per
// connection — without this, FK references in schema.ts are decorative.
sqlite.pragma("foreign_keys = ON");
// WAL improves concurrent read/write behavior for a local dev server.
sqlite.pragma("journal_mode = WAL");

export const db = drizzle(sqlite, { schema });
export const rawSqlite = sqlite;
