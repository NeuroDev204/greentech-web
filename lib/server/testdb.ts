import pg from "pg";
import { migrate } from "./migrate.ts";

// A migrated, truncated pool for TEST_DATABASE_URL. Throws when unset or when the
// database name does not end in _test.
export async function newTestDb(t?: { after: (fn: () => Promise<void>) => void }): Promise<pg.Pool> {
  const dsn = process.env.TEST_DATABASE_URL;
  if (!dsn) throw new Error("TEST_DATABASE_URL not set");
  const dbName = new URL(dsn).pathname.replace(/^\//, "");
  if (!dbName.endsWith("_test")) {
    throw new Error("refusing to run: TEST_DATABASE_URL database name must end with _test");
  }
  const pool = new pg.Pool({ connectionString: dsn, max: 5 });
  t?.after(() => pool.end());
  const c = await pool.connect();
  try {
    await migrate(c);
  } finally {
    c.release();
  }
  await pool.query(`DO $$
DECLARE tbls text;
BEGIN
  SELECT string_agg(format('%I', tablename), ',') INTO tbls FROM pg_tables WHERE schemaname = 'public';
  IF tbls IS NOT NULL THEN EXECUTE 'TRUNCATE ' || tbls || ' CASCADE'; END IF;
END $$`);
  return pool;
}
