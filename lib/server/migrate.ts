import { readdir, readFile } from "node:fs/promises";
import type pg from "pg";

const MIGRATION_LOCK_ID = 727001;
const MIGRATIONS_DIR = new URL("../../db/migrations/", import.meta.url);

// Applies every migration in name order inside one transaction; all are idempotent.
export async function migrate(client: pg.ClientBase): Promise<void> {
  const names = (await readdir(MIGRATIONS_DIR)).filter((n) => n.endsWith(".sql")).sort();
  await client.query("BEGIN");
  try {
    // Transaction-scoped lock: released automatically on commit/rollback.
    await client.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK_ID]);
    // Schema changes may outlast a per-request statement timeout.
    await client.query("SET LOCAL statement_timeout = 0");
    for (const n of names) {
      const sql = await readFile(new URL(n, MIGRATIONS_DIR), "utf8");
      try {
        await client.query(sql);
      } catch (err) {
        if (err instanceof Error) err.message = `migration ${n}: ${err.message}`;
        throw err;
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // keep the original error
    }
    throw err;
  }
}
