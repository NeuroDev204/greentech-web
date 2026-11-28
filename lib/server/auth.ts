import { SignJWT, jwtVerify } from "jose";
import { getConfig } from "./config.ts";
import { fail } from "./http.ts";
import { getUserById, type User } from "./users.ts";

export const COOKIE_NAME = "jwt";
export const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

const key = (secret: string) => new TextEncoder().encode(secret);

// Signs an HS256 token {userId, iat, exp} valid for 7 days from now.
export async function newToken(userId: string, secret: string, now: Date): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new SignJWT({ userId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt(iat)
    .setExpirationTime(iat + TOKEN_TTL_SECONDS)
    .sign(key(secret));
}

// Verifies signature (HS256 only) and expiry, returning the userId claim.
export async function parseToken(token: string, secret: string, now: Date): Promise<string> {
  const { payload } = await jwtVerify(token, key(secret), {
    algorithms: ["HS256"],
    currentDate: now,
    requiredClaims: ["exp"],
  });
  const id = payload.userId;
  if (typeof id !== "string" || id === "") throw new Error("token has no userId");
  return id;
}

// Set-Cookie value for the session cookie; Secure only in production.
export function sessionCookie(value: string, maxAge: number, production: boolean): string {
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${production ? "; Secure" : ""}`;
}

function readCookie(req: Request, name: string): string {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

// The active user for a valid jwt cookie, else null. Never throws on a bad token.
export async function getUser(req: Request): Promise<User | null> {
  const token = readCookie(req, COOKIE_NAME);
  if (!token) return null;
  let id: string;
  try {
    id = await parseToken(token, getConfig().jwtSecret, new Date());
  } catch {
    return null;
  }
  const u = await getUserById(id);
  return u && u.isActive ? u : null;
}

// Like getUser, but throws the 401 errors the Go Require middleware returned.
export async function requireUser(req: Request): Promise<User> {
  const token = readCookie(req, COOKIE_NAME);
  if (!token) throw fail("UNAUTHORIZED", "Bạn cần đăng nhập để thực hiện thao tác này.");
  let id: string;
  try {
    id = await parseToken(token, getConfig().jwtSecret, new Date());
  } catch {
    throw fail("SESSION_EXPIRED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  }
  const u = await getUserById(id);
  if (!u || !u.isActive) throw fail("SESSION_EXPIRED", "Tài khoản không còn hiệu lực. Vui lòng đăng nhập lại.");
  return u;
}
