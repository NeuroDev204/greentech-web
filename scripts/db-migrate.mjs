// Usage: DATABASE_URL=postgres://... node scripts/db-migrate.mjs
import pg from "pg";
import { migrate } from "../lib/server/migrate.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  await migrate(client);
  console.log("migrations applied");
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await client.end();
}
