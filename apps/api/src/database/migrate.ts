import "reflect-metadata";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Database } from "./database";
import { assertLocalDemo } from "../config";

export async function migrate(db: Database): Promise<void> {
  await db.transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(42103011)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT clock_timestamp())",
    );
    const folder = resolve(process.cwd(), "src/database/migrations");
    for (const name of (await readdir(folder))
      .filter((name) => name.endsWith(".sql"))
      .sort()) {
      const exists = await client.query(
        "SELECT 1 FROM schema_migrations WHERE name = $1",
        [name],
      );
      if (exists.rowCount) continue;
      await client.query(await readFile(resolve(folder, name), "utf8"));
      await client.query("INSERT INTO schema_migrations(name) VALUES ($1)", [
        name,
      ]);
    }
  });
}

if (require.main === module) {
  const db = new Database();
  Promise.resolve()
    .then(() => assertLocalDemo())
    .then(() => migrate(db))
    .then(() => console.log("Migraciones del integrador aplicadas."))
    .catch(() => {
      console.error("No se pudieron aplicar las migraciones.");
      process.exitCode = 1;
    })
    .finally(() => db.close());
}
