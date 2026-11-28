// Creates or updates the admin user from ADMIN_EMAIL / ADMIN_PASSWORD (bcrypt cost 10).
// Usage: DATABASE_URL=... ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/seed-admin.mjs
import pg from "pg";
import bcrypt from "bcryptjs";

const { DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!DATABASE_URL || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error("DATABASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD are required");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 1 });
try {
  const hash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const r = await pool.query(
    `INSERT INTO users (username, email, password, is_active) VALUES ('admin', $1, $2, true)
     ON CONFLICT (email) DO UPDATE SET password = EXCLUDED.password, is_active = true
     RETURNING (xmax = 0) AS created`,
    [ADMIN_EMAIL.toLowerCase(), hash],
  );
  console.log(r.rows[0].created ? "admin account created" : "admin account updated");
} finally {
  await pool.end();
}
