import { query, withTx } from "./db.ts";
import { fail } from "./http.ts";

const MAX_PER_EMAIL = 5;
const MAX_PER_IP = 20;

export const TOO_MANY_MESSAGE = "Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.";

// First entry of x-forwarded-for, else "unknown".
export function clientIp(req: Request): string {
  const first = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  return first || "unknown";
}

// Reserves one login attempt. In ONE short transaction that holds advisory locks on the email and the IP
// (taken in a fixed order, so concurrent attempts cannot deadlock) it counts the last 15 minutes and either
// throws TOO_MANY_ATTEMPTS at >= 5 for the email / >= 20 for the IP (adding no row) or inserts a pending
// attempt row. The caller then runs bcrypt outside the transaction and calls clearFailures on success, so
// parallel guesses cannot all pass the count before any of them is stored.
export async function reserveAttempt(email: string, ip: string): Promise<void> {
  const e = email.toLowerCase();
  await withTx(async (c) => {
    const keys = await c.query<{ k: string }>(
      "SELECT k::text FROM (VALUES (hashtext($1)), (hashtext($2))) v(k) ORDER BY k",
      ["login-email:" + e, "login-ip:" + ip],
    );
    for (const { k } of keys.rows) await c.query("SELECT pg_advisory_xact_lock($1::bigint)", [k]);
    const r = await c.query<{ by_email: number; by_ip: number }>(
      `SELECT count(*) FILTER (WHERE email = $1)::int AS by_email,
              count(*) FILTER (WHERE ip = $2)::int AS by_ip
         FROM login_attempts
        WHERE at > now() - interval '15 minutes' AND (email = $1 OR ip = $2)`,
      [e, ip],
    );
    const { by_email, by_ip } = r.rows[0];
    if (by_email >= MAX_PER_EMAIL || by_ip >= MAX_PER_IP) throw fail("TOO_MANY_ATTEMPTS", TOO_MANY_MESSAGE);
    await c.query("INSERT INTO login_attempts (email, ip) VALUES ($1, $2)", [e, ip]);
    // Keep the table small; only the last 15 minutes ever count.
    await c.query("DELETE FROM login_attempts WHERE at < now() - interval '1 day'");
  });
}

export async function clearFailures(email: string): Promise<void> {
  await query("DELETE FROM login_attempts WHERE email = $1", [email.toLowerCase()]);
}
