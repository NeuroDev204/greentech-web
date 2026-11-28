import pg from "pg";
import { attachDatabasePool } from "@vercel/functions";
import { getConfig } from "./config.ts";
import { AppError } from "./http.ts";

let pool: pg.Pool | undefined;

export function getPool(): pg.Pool {
  if (!pool) {
    pool = new pg.Pool({
      connectionString: getConfig().databaseUrl,
      max: 3,
      query_timeout: 5000,
      // pool.connect() would otherwise wait forever on a slow or unreachable database.
      connectionTimeoutMillis: 5000,
    });
    if (process.env.VERCEL) attachDatabasePool(pool);
  }
  return pool;
}

export function query<T extends pg.QueryResultRow = any>(sql: string, params?: unknown[]): Promise<pg.QueryResult<T>> {
  return getPool().query<T>(sql, params as any[]);
}

export async function withTx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await getPool().connect();
  // Released with an error when the body or the rollback failed, so a broken connection is destroyed.
  let broken: Error | undefined;
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (err) {
    // A domain error (AppError) leaves the connection healthy; anything else may not.
    if (!(err instanceof AppError)) broken = err instanceof Error ? err : new Error(String(err));
    try {
      await c.query("ROLLBACK");
    } catch (rollbackErr) {
      // the original error is the one worth reporting
      broken = rollbackErr instanceof Error ? rollbackErr : new Error(String(rollbackErr));
    }
    throw err;
  } finally {
    c.release(broken);
  }
}
