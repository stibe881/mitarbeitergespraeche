import { migrate } from "drizzle-orm/mysql2/migrator";
import fs from "fs";
import path from "path";
import { getDb } from "../db";

/**
 * Applies the checked-in SQL migrations that have not run yet. The build copies
 * them next to the server bundle, so a host without the development tooling
 * (drizzle-kit) still gets its schema on start.
 */
export async function runMigrations(): Promise<void> {
  const bundled = path.resolve(import.meta.dirname, "drizzle");
  const source = path.resolve(import.meta.dirname, "../..", "drizzle");
  const migrationsFolder = fs.existsSync(
    path.join(bundled, "meta", "_journal.json")
  )
    ? bundled
    : source;
  const db = await getDb();
  if (!db) throw new Error("DATABASE_URL is not configured");
  await migrate(db, { migrationsFolder });
}
