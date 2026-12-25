import { readFileSync } from "node:fs";
import path from "node:path";

describe("production startup", () => {
  it("migrates and idempotently seeds the database before serving requests", () => {
    const packageJson = JSON.parse(
      readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    );
    expect(packageJson.scripts["start:prod"]).toBe(
      "node dist/src/db/migrate.js && node dist/src/db/seed-if-empty.js && node dist/src/server.js"
    );
  });
});
