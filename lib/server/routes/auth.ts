import bcrypt from "bcryptjs";
import { TOKEN_TTL_SECONDS, newToken, requireUser, sessionCookie } from "../auth.ts";
import { getConfig } from "../config.ts";
import { errStatus, handle, json } from "../http.ts";
import { clearFailures, clientIp, reserveAttempt } from "../loginLimit.ts";
import { getUserByEmail, type User } from "../users.ts";

// Compared when no usable account exists, so response time does not reveal whether it does.
const dummyHash = bcrypt.hashSync("dummy-password", 10);

const publicUser = (u: User) => ({ _id: u.id, username: u.username, email: u.email });

async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const login = handle(async (req) => {
  const body = await readBody(req);
  const email = body.email;
  if (typeof email !== "string" || email === "") throw errStatus(400, "Email is required and must be a string");
  const password = body.password;
  if (typeof password !== "string" || password === "") throw errStatus(400, "Password is required and must be a string");

  const ip = clientIp(req);
  await reserveAttempt(email, ip); // counts and records the attempt before bcrypt runs

  const u = await getUserByEmail(email);
  const usable = u !== null && u.isActive;
  const ok = await bcrypt.compare(password, usable ? u.passwordHash : dummyHash);
  if (!ok || !usable) {
    throw errStatus(401, "Invalid credentials");
  }
  await clearFailures(email);

  const cfg = getConfig();
  const token = await newToken(u.id, cfg.jwtSecret, new Date());
  const res = json(200, "Login successful", publicUser(u));
  res.headers.append("Set-Cookie", sessionCookie(token, TOKEN_TTL_SECONDS, cfg.production));
  return res;
});

export const logout = handle(async () => {
  const res = json(200, "Logout successful", null);
  res.headers.append("Set-Cookie", sessionCookie("", 0, getConfig().production));
  return res;
});

export const me = handle(async (req) => {
  const u = await requireUser(req);
  return json(200, "Current user", publicUser(u));
});
