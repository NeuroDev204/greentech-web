// Usage: DATABASE_URL=postgres://... node scripts/seed-foxess.mjs   (run db-migrate.mjs first)
import pg from "pg";
import { seedFoxess } from "../lib/server/seed/foxess.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  const { created, skipped } = await seedFoxess(client);
  console.log("created:", created.join(", ") || "-");
  console.log("skipped (already there):", skipped.join(", ") || "-");
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await client.end();
}
