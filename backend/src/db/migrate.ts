// Applies pending Drizzle migrations to the local SQLite DB.
// Run via `npm run db:migrate`. Safe to re-run — drizzle tracks applied
// migrations in its own bookkeeping table.
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { db, rawSqlite } from "./client";

migrate(db, { migrationsFolder: "./drizzle" });
// eslint-disable-next-line no-console
console.log("Migrations applied.");
rawSqlite.close();
