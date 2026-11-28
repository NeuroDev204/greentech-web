import { describe, it, after } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const brands = await import("./brands.ts");
const { newToken } = await import("../auth.ts");
const { createUser } = await import("../users.ts");
const { newTestDb } = await import("../testdb.ts");
const { getPool } = await import("../db.ts");

const ctx = { params: Promise.resolve({}) };
let cookie = "";
async function call(fn, method, path, { body, auth = true } = {}) {
  const res = await fn(
    new Request("http://x" + path, { method, headers: auth ? { cookie } : {}, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }),
    ctx,
  );
  return { res, status: res.status, out: await res.json() };
}

describe("brand routes", { skip: !process.env.TEST_DATABASE_URL }, () => {
  after(() => getPool().end());

  it("list, create, validation, duplicates and live device counts", async (t) => {
    const pool = await newTestDb(t);
    const u = await createUser({ username: "admin", email: "admin@x.com", passwordHash: "x", isActive: true });
    cookie = "jwt=" + (await newToken(u.id, process.env.JWT_SECRET, new Date()));

    const empty = await call(brands.list, "GET", "/api/brands", { auth: false });
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.out.data, []);
    assert.equal(empty.res.headers.get("cache-control"), "public, max-age=0, must-revalidate");
    assert.equal(empty.res.headers.get("vercel-cdn-cache-control"), "max-age=60, stale-while-revalidate=86400");

    const adminList = await call(brands.list, "GET", "/api/brands?admin=1");
    assert.equal(adminList.res.headers.get("cache-control"), "private, no-store");

    assert.equal((await call(brands.create, "POST", "/api/brands", { body: { name: "Solis" }, auth: false })).status, 401);

    const blank = await call(brands.create, "POST", "/api/brands", { body: { name: "   " } });
    assert.equal(blank.status, 400);
    assert.equal(blank.out.code, "VALIDATION_FAILED");
    assert.ok(blank.out.fields.name);
    const bad = await call(brands.create, "POST", "/api/brands", { body: "{nope" });
    assert.equal(bad.out.code, "INVALID_JSON");

    const created = await call(brands.create, "POST", "/api/brands", { body: { name: "  Solis  " } });
    assert.equal(created.status, 201);
    const b = created.out.data;
    assert.ok(b._id);
    assert.equal(b.name, "Solis");
    assert.equal(b.deviceCount, 0);

    const dup = await call(brands.create, "POST", "/api/brands", { body: { name: "SOLIS" } });
    assert.equal(dup.status, 409);
    assert.equal(dup.out.code, "CONFLICT");

    const c = (await pool.query("INSERT INTO device_categories (name_vi) VALUES ('A') RETURNING id")).rows[0].id;
    await pool.query("INSERT INTO devices (name_vi, category_id, brand_id) VALUES ('Solis 5K', $1, $2)", [c, b._id]);
    await pool.query("INSERT INTO devices (name_vi, category_id, brand_id, deleted_at) VALUES ('Solis 10K', $1, $2, now())", [c, b._id]);

    const after_ = await call(brands.list, "GET", "/api/brands", { auth: false });
    const found = after_.out.data.find((x) => x._id === b._id);
    assert.equal(found.deviceCount, 1);
  });
});
