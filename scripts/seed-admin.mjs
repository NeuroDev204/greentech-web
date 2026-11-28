// Creates the admin user from ADMIN_EMAIL / ADMIN_PASSWORD unless one with that email exists.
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
  const email = ADMIN_EMAIL.toLowerCase();
  const existing = await pool.query("SELECT 1 FROM users WHERE email = $1", [email]);
  if (existing.rowCount > 0) {
    console.log("admin account already exists");
  } else {
    const hash = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await pool.query("INSERT INTO users (username, email, password, is_active) VALUES ('admin', $1, $2, true)", [email, hash]);
    console.log("default admin account created");
  }
} finally {
  await pool.end();
}
