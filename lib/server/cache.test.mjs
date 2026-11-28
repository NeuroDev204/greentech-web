import { describe, it, after } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const { viewerFor, withCache } = await import("./cache.ts");
const { newToken } = await import("./auth.ts");
const { createUser } = await import("./users.ts");
const { newTestDb } = await import("./testdb.ts");
const { getPool } = await import("./db.ts");

describe("withCache", () => {
  it("guest responses are CDN-cacheable", () => {
    const res = withCache(new Response("x"), true);
    assert.equal(res.headers.get("cache-control"), "public, max-age=0, must-revalidate");
    assert.equal(res.headers.get("vercel-cdn-cache-control"), "max-age=60, stale-while-revalidate=86400");
  });
  it("everything else is private, no-store", () => {
    const res = withCache(new Response("x"), false);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("vercel-cdn-cache-control"), null);
  });
});

describe("viewerFor", { skip: !process.env.TEST_DATABASE_URL }, () => {
  after(() => getPool().end());

  it("admin only with admin=1 and a valid cookie; cacheable only without an admin param", async (t) => {
    await newTestDb(t);
    const u = await createUser({ username: "a", email: "a@x.com", passwordHash: "x", isActive: true });
    const cookie = "jwt=" + (await newToken(u.id, process.env.JWT_SECRET, new Date()));
    const req = (qs, withCookie) =>
      new Request("http://x/api/y" + qs, { headers: withCookie ? { cookie } : {} });

    let v = await viewerFor(req("", false));
    assert.deepEqual([v.admin, v.cacheable], [null, true]);
    v = await viewerFor(req("", true));
    assert.deepEqual([v.admin, v.cacheable], [null, true], "valid cookie without admin=1 stays a guest view");
    v = await viewerFor(req("?admin=1", false));
    assert.deepEqual([v.admin, v.cacheable], [null, false]);
    v = await viewerFor(req("?admin=1", true));
    assert.equal(v.admin?.id, u.id);
    assert.equal(v.cacheable, false);
    v = await viewerFor(req("?admin=0", true));
    assert.deepEqual([v.admin, v.cacheable], [null, false]);
  });
});
