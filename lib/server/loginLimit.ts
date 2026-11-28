import { query } from "./db.ts";
import { fail } from "./http.ts";

const MAX_PER_EMAIL = 5;
const MAX_PER_IP = 20;

export const TOO_MANY_MESSAGE = "Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.";

// First entry of x-forwarded-for, else "unknown".
export function clientIp(req: Request): string {
  const first = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  return first || "unknown";
}

// Throws TOO_MANY_ATTEMPTS at >= 5 failures for the email or >= 20 for the IP in the last 15 minutes.
export async function checkLogin(email: string, ip: string): Promise<void> {
  const r = await query<{ by_email: number; by_ip: number }>(
    `SELECT count(*) FILTER (WHERE email = $1)::int AS by_email,
            count(*) FILTER (WHERE ip = $2)::int AS by_ip
       FROM login_attempts
      WHERE at > now() - interval '15 minutes' AND (email = $1 OR ip = $2)`,
    [email.toLowerCase(), ip],
  );
  const { by_email, by_ip } = r.rows[0];
  if (by_email >= MAX_PER_EMAIL || by_ip >= MAX_PER_IP) throw fail("TOO_MANY_ATTEMPTS", TOO_MANY_MESSAGE);
}

export async function recordFailure(email: string, ip: string): Promise<void> {
  await query("INSERT INTO login_attempts (email, ip) VALUES ($1, $2)", [email.toLowerCase(), ip]);
  // Keep the table small; only the last 15 minutes ever count.
  await query("DELETE FROM login_attempts WHERE at < now() - interval '1 day'");
}

export async function clearFailures(email: string): Promise<void> {
  await query("DELETE FROM login_attempts WHERE email = $1", [email.toLowerCase()]);
}
