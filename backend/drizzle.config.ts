import "dotenv/config";
import type { Config } from "drizzle-kit";

const dbPath = (process.env.DATABASE_URL ?? "file:./dev.db").replace(/^file:/, "");

export default {
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "sqlite",
  dbCredentials: {
    url: dbPath,
  },
} satisfies Config;
