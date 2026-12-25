import fs from "fs";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { db, rawSqlite } from "../src/db/client";

export function migrateTestDb() {
  migrate(db, { migrationsFolder: "./drizzle" });
}

export function closeTestDb() {
  const dbFile = (global as any).__TEST_DB_FILE__ as string | undefined;
  rawSqlite.close();
  if (dbFile) {
    for (const ext of ["", "-shm", "-wal"]) {
      const f = dbFile + ext;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  }
}
