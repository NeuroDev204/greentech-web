import { describe, it, after } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const { login, logout, me } = await import("./auth.ts");
const { newToken } = await import("../auth.ts");
const { createUser } = await import("../users.ts");
const { newTestDb } = await import("../testdb.ts");
const { getPool } = await import("../db.ts");

const nodeHash = "$2b$10$7YkYoHHmeLmM9d9OsAOwT.PLwr/OGcrUJ4yoOa/HmuRxeK.8GT2J2"; // "Admin@123"
const ctx = { params: Promise.resolve({}) };
const loginReq = (body, ip) =>
  new Request("http://x/api/auth/login", {
    method: "POST",
    headers: ip ? { "x-forwarded-for": ip } : {},
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const meReq = (token) => new Request("http://x/api/auth/me", { headers: token ? { cookie: "jwt=" + token } : {} });

async function setup(t) {
  const pool = await newTestDb(t);
  const u = await createUser({ username: "admin", email: "admin@x.com", passwordHash: nodeHash, isActive: true });
  await createUser({ username: "off", email: "off@x.com", passwordHash: nodeHash, isActive: false });
  return { pool, u };
}

describe("auth routes", { skip: !process.env.TEST_DATABASE_URL }, () => {
  after(() => getPool().end());

  it("login sets the cookie and returns the user", async (t) => {
    const { u } = await setup(t);
    const res = await login(loginReq({ email: "Admin@x.com", password: "Admin@123" }), ctx);
    assert.equal(res.status, 200);
    const sc = res.headers.get("set-cookie");
    for (const want of ["jwt=", "HttpOnly", "SameSite=Lax", "Max-Age=604800", "Path=/"]) assert.ok(sc.includes(want), sc);
    const body = await res.json();
    assert.equal(body.message, "Login successful");
    assert.deepEqual(body.data, { _id: u.id, username: "admin", email: "admin@x.com" });
  });

  it("login rejects bad input and credentials without a cookie", async (t) => {
    await setup(t);
    const cases = [
      ["missing email", { password: "Admin@123" }, "Email is required and must be a string", 400],
      ["email wrong type", { email: 5, password: "Admin@123" }, "Email is required and must be a string", 400],
      ["missing password", { email: "admin@x.com" }, "Password is required and must be a string", 400],
      ["password wrong type", { email: "admin@x.com", password: ["x"] }, "Password is required and must be a string", 400],
      ["invalid json", "nope", "Email is required and must be a string", 400],
      ["unknown email", { email: "nobody@x.com", password: "Admin@123" }, "Invalid credentials", 401],
      ["disabled", { email: "off@x.com", password: "Admin@123" }, "Invalid credentials", 401],
      ["wrong password", { email: "admin@x.com", password: "nope" }, "Invalid credentials", 401],
    ];
    for (const [name, body, msg, status] of cases) {
      const res = await login(loginReq(body, "3.3.3." + status), ctx);
      const out = await res.json();
      assert.equal(res.status, status, name);
      assert.equal(out.message, msg, name);
      assert.equal(res.headers.get("set-cookie"), null, name);
    }
  });

  it("5 wrong passwords -> 6th attempt 429 TOO_MANY_ATTEMPTS, even with correct password", async (t) => {
    await setup(t);
    for (let i = 0; i < 5; i++) {
      const res = await login(loginReq({ email: "admin@x.com", password: "bad" + i }, "4.4.4.4"), ctx);
      assert.equal(res.status, 401);
    }
    const res = await login(loginReq({ email: "admin@x.com", password: "Admin@123" }, "5.5.5.5"), ctx);
    assert.equal(res.status, 429);
    const out = await res.json();
    assert.equal(out.code, "TOO_MANY_ATTEMPTS");
    assert.equal(out.message, "Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.");
    assert.equal(res.headers.get("set-cookie"), null);
  });

  it("unknown email counts toward the limit", async (t) => {
    await setup(t);
    for (let i = 0; i < 5; i++) {
      const res = await login(loginReq({ email: "ghost@x.com", password: "x" }, "6.6.6." + i), ctx);
      assert.equal(res.status, 401);
    }
    const res = await login(loginReq({ email: "ghost@x.com", password: "x" }, "6.6.6.99"), ctx);
    assert.equal(res.status, 429);
  });

  it("a successful login clears the email's failures", async (t) => {
    await setup(t);
    for (let i = 0; i < 4; i++) await login(loginReq({ email: "admin@x.com", password: "bad" }, "7.7.7.7"), ctx);
    assert.equal((await login(loginReq({ email: "admin@x.com", password: "Admin@123" }, "7.7.7.7"), ctx)).status, 200);
    for (let i = 0; i < 4; i++) await login(loginReq({ email: "admin@x.com", password: "bad" }, "7.7.7.7"), ctx);
    assert.equal((await login(loginReq({ email: "admin@x.com", password: "Admin@123" }, "7.7.7.7"), ctx)).status, 200);
  });

  it("20 parallel wrong logins for one email: exactly 5 get 401, the rest 429", async (t) => {
    await setup(t);
    const res = await Promise.all(
      Array.from({ length: 20 }, (_, i) => login(loginReq({ email: "admin@x.com", password: "bad" + i }, "8.8.8.8"), ctx)),
    );
    const codes = res.map((x) => x.status);
    assert.equal(codes.filter((s) => s === 401).length, 5, codes.join());
    assert.equal(codes.filter((s) => s === 429).length, 15, codes.join());
    for (const x of res.filter((y) => y.status === 429)) assert.equal((await x.json()).code, "TOO_MANY_ATTEMPTS");
    const n = (await getPool().query("SELECT count(*)::int AS n FROM login_attempts")).rows[0].n;
    assert.equal(n, 5, "rejected attempts must not add rows");
  });

  it("25 parallel logins for different unknown emails from one IP: exactly 20 get 401, 5 get 429", async (t) => {
    await setup(t);
    const res = await Promise.all(
      Array.from({ length: 25 }, (_, i) => login(loginReq({ email: "ghost" + i + "@x.com", password: "x" }, "9.9.9.9"), ctx)),
    );
    const codes = res.map((x) => x.status);
    assert.equal(codes.filter((s) => s === 401).length, 20, codes.join());
    assert.equal(codes.filter((s) => s === 429).length, 5, codes.join());
  });

  it("failures older than 15 minutes are ignored", async (t) => {
    const { pool } = await setup(t);
    for (let i = 0; i < 5; i++) {
      await pool.query("INSERT INTO login_attempts (email, ip, at) VALUES ('admin@x.com', '1.2.3.4', now() - interval '16 minutes')");
    }
    assert.equal((await login(loginReq({ email: "admin@x.com", password: "Admin@123" }, "1.2.3.4"), ctx)).status, 200);
  });

  it("logout clears the cookie", async () => {
    const res = await logout(new Request("http://x/api/auth/logout", { method: "POST" }), ctx);
    const sc = res.headers.get("set-cookie");
    assert.equal(res.status, 200);
    assert.ok(sc.includes("jwt=;") && sc.includes("Max-Age=0"), sc);
  });

  it("me returns only id, username and email", async (t) => {
    const { u } = await setup(t);
    const tok = await newToken(u.id, process.env.JWT_SECRET, new Date());
    const res = await me(meReq(tok), ctx);
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).data, { _id: u.id, username: "admin", email: "admin@x.com" });
  });

  it("me without cookie or for a disabled user is 401", async (t) => {
    const { pool } = await setup(t);
    assert.equal((await me(meReq(""), ctx)).status, 401);
    const off = (await pool.query("SELECT id::text FROM users WHERE email = 'off@x.com'")).rows[0].id;
    const tok = await newToken(off, process.env.JWT_SECRET, new Date());
    assert.equal((await me(meReq(tok), ctx)).status, 401);
  });
});
