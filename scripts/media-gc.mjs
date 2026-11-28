// Finds (and with --delete removes) images in devices/ and products/ that no row references.
// Default: list only. Objects younger than --min-age (default 1h) are ignored, so an upload in flight is safe.
// Usage: node scripts/media-gc.mjs [--delete] [--min-age 1h]
// Reads DATABASE_URL, JWT_SECRET and the S3_* / MEDIA_PUBLIC_URL variables from the process environment
// (for production: `vercel env pull .env.production.local --environment=production`, then
// `node --env-file=.env.production.local scripts/media-gc.mjs`).
import { parseDuration, runMediaGc } from "../lib/server/mediaGc.ts";
import { getPool } from "../lib/server/db.ts";

const args = process.argv.slice(2);
let del = false;
let minAge = "1h";
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--delete") del = true;
  else if (args[i] === "--min-age" && args[i + 1] !== undefined) minAge = args[++i];
  else if (args[i].startsWith("--min-age=")) minAge = args[i].slice("--min-age=".length);
  else {
    console.error("usage: node scripts/media-gc.mjs [--delete] [--min-age 1h]");
    process.exit(2);
  }
}

let minAgeMs;
try {
  minAgeMs = parseDuration(minAge);
} catch (e) {
  console.error(e.message);
  process.exit(2);
}

try {
  await runMediaGc({ delete: del, minAgeMs });
} catch (e) {
  console.error("media-gc:", e);
  process.exitCode = 1;
} finally {
  await getPool().end().catch(() => {});
}
