import pg from "pg";
import { attachDatabasePool } from "@vercel/functions";
import { getConfig } from "./config.ts";

let pool: pg.Pool | undefined;

export function getPool(): pg.Pool {
  if (!pool) {
    pool = new pg.Pool({
      connectionString: getConfig().databaseUrl,
      max: 3,
      query_timeout: 5000,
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
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (err) {
    try {
      await c.query("ROLLBACK");
    } catch {
      // the original error is the one worth reporting
    }
    throw err;
  } finally {
    c.release();
  }
}
