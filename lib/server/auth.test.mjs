import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const { newToken, parseToken, getUser, requireUser, sessionCookie } = await import("./auth.ts");
const { reserveAttempt, clearFailures, clientIp } = await import("./loginLimit.ts");
const { createUser } = await import("./users.ts");
const { newTestDb } = await import("./testdb.ts");
const { getPool } = await import("./db.ts");
const { AppError } = await import("./http.ts");

// Generated once with Node: jwt.sign({userId:"u1"}, "test-secret", {expiresIn:"3650d"}).
const nodeToken =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJ1MSIsImlhdCI6MTc5NTc1MzkzNiwiZXhwIjoyMTExMTEzOTM2fQ.kKktehr7a3GVQqlFu5nZ0HPttQlTSRZ3jYwIJ1fmMzg";
// Generated once with Node: bcrypt.hashSync("Admin@123", 10).
const nodeHash = "$2b$10$7YkYoHHmeLmM9d9OsAOwT.PLwr/OGcrUJ4yoOa/HmuRxeK.8GT2J2";
// Generated once with the Go test helper: bcrypt.GenerateFromPassword("Admin@123", 10) (x/crypto, $2a$ prefix).
const goHash = "$2a$10$4AAxce0TAJYGm.xKL8zBz.qp/966B.r9BIOLpCnyfKDZpRUWEy52.";

if (process.env.TEST_DATABASE_URL) after(() => getPool().end());

const req = (cookie, headers = {}) =>
  new Request("http://x/api", { headers: { ...(cookie ? { cookie } : {}), ...headers } });
const rejectsWith = async (p, code, message) => {
  await assert.rejects(p, (e) => {
    assert.ok(e instanceof AppError, String(e));
    assert.equal(e.code, code);
    if (message) assert.equal(e.message, message);
    return true;
  });
};

describe("tokens", () => {
  it("accepts a token issued by Node jsonwebtoken", async () => {
    assert.equal(await parseToken(nodeToken, "test-secret", new Date()), "u1");
  });

  it("rejects wrong secret, expired, alg=none and garbage", async () => {
    await assert.rejects(parseToken(nodeToken, "other", new Date()));
    await assert.rejects(parseToken(nodeToken, "test-secret", new Date("2040-01-01T00:00:00Z")));
    const none = "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJ1c2VySWQiOiJ1MSIsImV4cCI6MjExMTExMzkzNn0.";
    await assert.rejects(parseToken(none, "test-secret", new Date()));
    await assert.rejects(parseToken("garbage", "test-secret", new Date()));
  });

  it("round trips and expires after 7 days", async () => {
    const now = new Date();
    const tok = await newToken("abc", "s-secret-0123456789", now);
    assert.equal(await parseToken(tok, "s-secret-0123456789", new Date(now.getTime() + 24 * 3600e3)), "abc");
    await assert.rejects(parseToken(tok, "s-secret-0123456789", new Date(now.getTime() + 8 * 24 * 3600e3)));
  });
});

describe("bcrypt", () => {
  it("verifies a hash made by Node", async () => {
    assert.ok(await bcrypt.compare("Admin@123", nodeHash));
  });
  it("a bcrypt hash produced by Go x/crypto ($2a$10$...) verifies", async () => {
    assert.ok(await bcrypt.compare("Admin@123", goHash));
    assert.ok(!(await bcrypt.compare("nope", goHash)));
  });
});

describe("sessionCookie", () => {
  it("sets attributes and Secure only in production", () => {
    const dev = sessionCookie("tok", 604800, false);
    for (const want of ["jwt=tok", "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=604800"]) assert.ok(dev.includes(want), dev);
    assert.ok(!dev.includes("Secure"));
    assert.ok(sessionCookie("tok", 604800, true).includes("Secure"));
  });
});

describe("clientIp", () => {
  it("is the first x-forwarded-for entry, else unknown", () => {
    assert.equal(clientIp(req("", { "x-forwarded-for": "1.2.3.4, 5.6.7.8" })), "1.2.3.4");
    assert.equal(clientIp(req("")), "unknown");
  });
});

describe("getUser / requireUser", { skip: !process.env.TEST_DATABASE_URL }, () => {
  const secret = () => process.env.JWT_SECRET;
  const cookieFor = async (id) => "jwt=" + (await newToken(id, secret(), new Date()));

  it("distinguishes missing, bad, disabled, unknown and active", async (t) => {
    await newTestDb(t);
    const active = await createUser({ username: "a", email: "a@x.com", passwordHash: nodeHash, isActive: true });
    const off = await createUser({ username: "b", email: "b@x.com", passwordHash: nodeHash, isActive: false });
    const expired = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";

    await rejectsWith(requireUser(req("")), "UNAUTHORIZED", "Bạn cần đăng nhập để thực hiện thao tác này.");
    await rejectsWith(requireUser(req("jwt=garbage")), "SESSION_EXPIRED", expired);
    await rejectsWith(requireUser(req("jwt=" + nodeToken)), "SESSION_EXPIRED", expired);
    await rejectsWith(requireUser(req(await cookieFor(off.id))), "SESSION_EXPIRED", "Tài khoản không còn hiệu lực. Vui lòng đăng nhập lại.");
    await rejectsWith(requireUser(req(await cookieFor("u1"))), "SESSION_EXPIRED");
    await rejectsWith(requireUser(req(await cookieFor("123e4567-e89b-12d3-a456-426614174000"))), "SESSION_EXPIRED");
    const u = await requireUser(req("a=b; " + (await cookieFor(active.id.toUpperCase())) + "; c=d"));
    assert.equal(u.email, "a@x.com");

    assert.equal(await getUser(req("")), null);
    assert.equal(await getUser(req("jwt=garbage")), null);
    assert.equal(await getUser(req("jwt=" + nodeToken)), null);
    assert.equal(await getUser(req(await cookieFor(off.id))), null);
    assert.equal(await getUser(req(await cookieFor("123e4567-e89b-12d3-a456-426614174000"))), null);
    assert.equal((await getUser(req(await cookieFor(active.id)))).email, "a@x.com");
  });
});

describe("login limit", { skip: !process.env.TEST_DATABASE_URL }, () => {
  const tooMany = "Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.";
  const count = async (pool) => (await pool.query("SELECT count(*)::int AS n FROM login_attempts")).rows[0].n;

  it("blocks the 6th attempt per email (case-insensitive), not before, and a rejection adds no row", async (t) => {
    const pool = await newTestDb(t);
    await reserveAttempt("A@x.com", "10.0.0.1");
    for (let i = 1; i < 5; i++) await reserveAttempt("a@x.com", "10.0.0." + i);
    await rejectsWith(reserveAttempt("A@X.com", "9.9.9.9"), "TOO_MANY_ATTEMPTS", tooMany);
    assert.equal(await count(pool), 5);
    await reserveAttempt("other@x.com", "9.9.9.9");
  });

  it("blocks the 21st attempt per IP", async (t) => {
    await newTestDb(t);
    for (let i = 0; i < 20; i++) await reserveAttempt("u" + i + "@x.com", "7.7.7.7");
    await rejectsWith(reserveAttempt("new@x.com", "7.7.7.7"), "TOO_MANY_ATTEMPTS");
    await reserveAttempt("new@x.com", "8.8.8.8");
  });

  it("failures older than 15 min are ignored", async (t) => {
    const pool = await newTestDb(t);
    for (let i = 0; i < 5; i++) {
      await pool.query("INSERT INTO login_attempts (email, ip, at) VALUES ('a@x.com', '1.1.1.1', now() - interval '16 minutes')");
    }
    await reserveAttempt("a@x.com", "1.1.1.1");
  });

  it("clearFailures resets the email counter", async (t) => {
    await newTestDb(t);
    for (let i = 0; i < 5; i++) await reserveAttempt("a@x.com", "1.1.1." + i);
    await clearFailures("A@x.com");
    await reserveAttempt("a@x.com", "2.2.2.2");
  });
});
