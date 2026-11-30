import { describe, it, after } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const dev = await import("./devicesRead.ts");
const { newToken } = await import("../auth.ts");
const { createUser } = await import("../users.ts");
const { newTestDb } = await import("../testdb.ts");
const { getPool } = await import("../db.ts");

let pool;
const cat = async (name, { percent = 0, specType = null } = {}) =>
  (await pool.query("INSERT INTO device_categories (name_vi, name_en, markup_percent, spec_type) VALUES ($1,$1,$2,$3) RETURNING id", [name, percent, specType])).rows[0].id;
const brand = async (name) => (await pool.query("INSERT INTO brands (name) VALUES ($1) RETURNING id", [name])).rows[0].id;
// a negative cost means no price yet (NULL)
const seed = async (catId, nameVi, nameEn = "", cost = 1, brandId = null) =>
  (await pool.query("INSERT INTO devices (name_vi, name_en, cost_price, category_id, brand_id) VALUES ($1,$2,$3,$4,$5) RETURNING id",
    [nameVi, nameEn, cost < 0 ? null : cost, catId, brandId])).rows[0].id;
const seedInv = async (catId, brandId, nameVi, cost, powerKw, phase, type) => {
  const id = await seed(catId, nameVi, "", cost, brandId);
  await pool.query("INSERT INTO inverter_specs (device_id, power_kw, phase, inverter_type) VALUES ($1,$2,$3,$4)", [id, powerKw, phase, type]);
  return id;
};

let cookie = "";
async function setup(t) {
  pool = await newTestDb(t);
  const u = await createUser({ username: "admin", email: "admin@x.com", passwordHash: "x", isActive: true });
  cookie = "jwt=" + (await newToken(u.id, process.env.JWT_SECRET, new Date()));
}
async function call(fn, path, { auth = false, id } = {}) {
  const res = await fn(new Request("http://x" + path, { headers: auth ? { cookie } : {} }), { params: Promise.resolve(id ? { id } : {}) });
  return { res, status: res.status, text: null, out: await res.json() };
}
const CACHEABLE = "public, max-age=0, must-revalidate";

describe("device read routes", { skip: !process.env.TEST_DATABASE_URL }, () => {
  after(() => getPool().end());

  it("list has the exact JSON shape; price = cost + percent, rounded up to 10,000; costPrice hidden from guests", async (t) => {
    await setup(t);
    const c = await cat("Biến tần", { percent: 20, specType: "inverter" });
    const b = await brand("Luxpower");
    const id = await seedInv(c, b, "Luxpower ECO 5K", 12100000, 5.5, "1 pha", "Hybrid");
    await seed(c, "Không giá", "", -1);
    const { status, out, res } = await call(dev.list, "/api/devices?sort=price_asc");
    assert.equal(status, 200);
    assert.equal(out.message, "Fetch devices successful");
    assert.deepEqual(Object.keys(out.data), ["items", "page", "pageSize", "total", "totalPages", "facets"]);
    assert.deepEqual([out.data.page, out.data.pageSize, out.data.total, out.data.totalPages], [1, 12, 2, 1]);
    const d = out.data.items[0];
    assert.deepEqual(Object.keys(d), ["_id", "nameVi", "nameEn", "price", "shortDescVi", "shortDescEn", "descriptionVi", "descriptionEn",
      "imgSrc", "enStatus", "category", "createdAt", "updatedAt", "brand", "specs", "batterySpecs", "modelCode"]);
    assert.equal(d._id, id);
    assert.strictEqual(d.price, 14520000);
    assert.strictEqual(out.data.items[1].price, 0);
    assert.deepEqual(d.category, { _id: c, nameVi: "Biến tần", nameEn: "Biến tần" });
    assert.deepEqual(d.brand, { _id: b, name: "Luxpower" });
    assert.deepEqual(d.specs, { powerKw: 5.5, phase: "1 pha", inverterType: "Hybrid" });
    assert.strictEqual(typeof d.specs.powerKw, "number");
    assert.equal(out.data.items[1].brand, null);
    assert.equal(out.data.items[1].specs, null);
    assert.strictEqual(d.batterySpecs, null);
    assert.match(d.createdAt, /^\d{4}-\d\d-\d\dT.*Z$/);
    assert.deepEqual(out.data.facets, {
      categories: [{ _id: c, nameVi: "Biến tần", nameEn: "Biến tần", count: 2 }],
      brands: [{ _id: b, name: "Luxpower", count: 1 }],
      types: [{ value: "Hybrid", count: 1 }],
      phases: [{ value: "1 pha", count: 1 }],
      batteryTypes: [],
    });
    assert.strictEqual(out.data.facets.categories[0].count, 2);
    const raw = JSON.stringify(out);
    assert.ok(!raw.includes("costPrice") && !raw.includes("12100000") && !raw.includes("markup"));
    assert.equal(res.headers.get("cache-control"), CACHEABLE);
    assert.equal(res.headers.get("vercel-cdn-cache-control"), "max-age=60, stale-while-revalidate=86400");
  });

  it("guest list never contains costPrice (valid cookie, no admin param)", async (t) => {
    await setup(t);
    const c = await cat("A", { percent: 5 });
    await seed(c, "d", "", 100000);
    const { out, res } = await call(dev.list, "/api/devices", { auth: true });
    assert.ok(!JSON.stringify(out).includes("costPrice"));
    assert.equal(out.data.items[0].price, 110000);
    assert.equal(res.headers.get("cache-control"), CACHEABLE);
  });

  it("admin=1 + cookie list contains costPrice and is no-store", async (t) => {
    await setup(t);
    const c = await cat("A", { percent: 5 });
    await seed(c, "d", "", 100000);
    await seed(c, "nocost", "", -1);
    const { out, res } = await call(dev.list, "/api/devices?admin=1&sort=price_asc", { auth: true });
    assert.strictEqual(out.data.items[0].costPrice, 100000);
    assert.strictEqual(out.data.items[0].price, 110000);
    assert.equal("costPrice" in out.data.items[1], false); // omitted, not null
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("vercel-cdn-cache-control"), null);
    // admin=1 without a cookie stays a guest view, but never cacheable
    const g = await call(dev.list, "/api/devices?admin=1");
    assert.ok(!JSON.stringify(g.out).includes("costPrice"));
    assert.equal(g.res.headers.get("cache-control"), "private, no-store");
  });

  it("invalid query is INVALID_QUERY with all fields", async (t) => {
    await setup(t);
    const { status, out } = await call(dev.list, "/api/devices?sort=foo&page=0&lang=fr");
    assert.equal(status, 400);
    assert.equal(out.code, "INVALID_QUERY");
    assert.deepEqual(Object.keys(out.fields).sort(), ["lang", "page", "sort"]);
  });

  it("get one: guest, admin, trashed, bad id, unknown id", async (t) => {
    await setup(t);
    const c = await cat("A", { percent: 5 });
    const id = await seed(c, "one", "", 100000);
    const g = await call(dev.get, "/api/devices/" + id, { id });
    assert.equal(g.status, 200);
    assert.equal(g.out.message, "Fetch device successful");
    assert.equal(g.out.data.nameVi, "one");
    assert.strictEqual(g.out.data.price, 110000);
    assert.equal("costPrice" in g.out.data, false);
    assert.equal(g.res.headers.get("cache-control"), CACHEABLE);
    const a = await call(dev.get, "/api/devices/" + id + "?admin=1", { id, auth: true });
    assert.strictEqual(a.out.data.costPrice, 100000);
    assert.equal(a.res.headers.get("cache-control"), "private, no-store");

    await pool.query("UPDATE devices SET deleted_at = now() WHERE id = $1", [id]);
    const gone = await call(dev.get, "/api/devices/" + id, { id });
    assert.equal(gone.status, 404);
    assert.equal(gone.out.code, "DEVICE_NOT_FOUND");
    assert.equal(gone.out.message, "Không tìm thấy thiết bị (có thể đã bị xoá).");
    const unknown = await call(dev.get, "/x", { id: "123e4567-e89b-12d3-a456-426614174000" });
    assert.equal(unknown.out.code, "DEVICE_NOT_FOUND");
    const bad = await call(dev.get, "/api/devices/nope", { id: "nope" });
    assert.equal(bad.status, 400);
    assert.equal(bad.out.code, "INVALID_ID");
  });
});
