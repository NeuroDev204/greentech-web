import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const { list, create, remove } = await import("./products.ts");
const { newToken } = await import("../auth.ts");
const { createUser } = await import("../users.ts");
const { newTestDb } = await import("../testdb.ts");
const { getPool } = await import("../db.ts");
const { presignUpload } = await import("../media.ts");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
let cookie = "";
let user;
let pool;

async function upload(folder = "products", body = PNG, name = "pic.png") {
  const r = await presignUpload({ folder, filename: name, contentType: "image/png", size: body.length });
  const res = await fetch(r.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/png" }, body });
  assert.equal(res.status, 200, await res.text());
  return r.publicUrl;
}
const exists = async (url) => (await fetch(url)).status === 200;

async function setup(t) {
  pool = await newTestDb(t);
  user = await createUser({ username: "admin", email: "a@x.com", passwordHash: "x", isActive: true });
  cookie = "jwt=" + (await newToken(user.id, process.env.JWT_SECRET, new Date()));
  t.mock.method(console, "error", () => {});
}

async function call(fn, method, path, { body, auth = true, id, raw } = {}) {
  const headers = {};
  if (auth) headers.cookie = cookie;
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fn(
    new Request("http://x" + path, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) }),
    { params: Promise.resolve(id ? { id } : {}) },
  );
  return { res, status: res.status, out: await res.json() };
}
const post = (body, o) => call(create, "POST", "/api/products", { body, ...o });
const valid = async (abbr, extra = {}) => ({
  abbr, nameVi: "vi", nameEn: "en", descriptionVi: "dv", descriptionEn: "de", category: "removal", imgSrc: await upload(), ...extra,
});
const getList = async () => (await call(list, "GET", "/api/products", { auth: false })).out.data;
const count = async () => Number((await pool.query("SELECT count(*) FROM products")).rows[0].count);

describe("products routes", { skip: !process.env.TEST_DATABASE_URL }, () => {
  after(() => getPool().end());

  it("parses tags and featured, stores created_by, hides it", async (t) => {
    await setup(t);
    const g1 = await upload();
    const g2 = await upload();
    const r = await post(await valid("A1", { tags: " a, b ,,c", featured: true, badge: " NEW ", gallery: [g1, g2] }));
    assert.equal(r.status, 201, JSON.stringify(r.out));
    const p = r.out.data;
    assert.deepEqual(p.tags, ["a", "b", "c"]);
    assert.equal(p.featured, true);
    assert.equal(p.badge, "NEW");
    assert.deepEqual(p.gallery, [g1, g2]);
    assert.ok(!JSON.stringify(r.out).includes("createdBy"));
    const by = (await pool.query("SELECT created_by::text AS by FROM products WHERE id = $1", [p._id])).rows[0].by;
    assert.equal(by, user.id);

    const r2 = await post(await valid("A2", { featured: "yes", tags: ["x", " y ", ""] }));
    assert.equal(r2.status, 201);
    assert.equal(r2.out.data.featured, false);
    assert.deepEqual(r2.out.data.tags, ["x", "y"]);
    assert.deepEqual(r2.out.data.gallery, []);
    assert.ok(!("badge" in r2.out.data), "empty badge should be omitted");
    const r3 = await post(await valid("A3"));
    assert.deepEqual(r3.out.data.tags, []);
  });

  it("validation rejects with 400 and writes nothing", async (t) => {
    await setup(t);
    const bad = await valid("V1", { category: "other" });
    const missing = await valid("V2");
    delete missing.nameEn;
    const many = [];
    for (let i = 0; i < 6; i++) many.push(await upload());
    const tooMany = await valid("V3", { gallery: many });
    const cases = {
      category: [bad, "category must be removal or coating"],
      missing: [missing, "nameEn is required"],
      "gallery > 5": [tooMany, "Gallery allows at most 5 images"],
    };
    for (const [name, [body, msg]] of Object.entries(cases)) {
      const r = await post(body);
      assert.equal(r.status, 400, name);
      assert.equal(r.out.message, msg, name);
      assert.equal(await exists(body.imgSrc), true, name + ": uploaded object untouched");
    }
    assert.equal(await count(), 0);
    assert.equal((await post(undefined, { raw: "{nope" })).out.code, "INVALID_JSON");
  });

  it("requires an image", async (t) => {
    await setup(t);
    const body = await valid("N1");
    delete body.imgSrc;
    const r = await post(body);
    assert.equal(r.status, 400);
    assert.equal(r.out.message, "Image is required");
  });

  it("rejects a gallery URL that is not one of our products uploads, inserting nothing", async (t) => {
    await setup(t);
    const foreign = await upload("devices");
    for (const bad of ["https://evil.example/x.png", foreign]) {
      const r = await post(await valid("U1", { gallery: [bad] }));
      assert.equal(r.status, 400, bad);
      assert.equal(r.out.code, "VALIDATION_FAILED");
      assert.ok(r.out.fields.image);
    }
    assert.equal(await count(), 0);
  });

  it("duplicate abbr yields 409 and removes only the unreferenced uploads", async (t) => {
    await setup(t);
    const first = await valid("D1");
    assert.equal((await post(first)).status, 201);
    const fresh = await valid("D1");
    const dup = await post({ ...fresh, gallery: [first.imgSrc] });
    assert.equal(dup.status, 409);
    assert.equal(dup.out.message, "Product abbr already exists");
    assert.equal(await exists(fresh.imgSrc), false, "unreferenced upload removed");
    assert.equal(await exists(first.imgSrc), true, "referenced upload kept");
  });

  it("requires auth before touching storage", async (t) => {
    await setup(t);
    const body = await valid("X1");
    const r = await post(body, { auth: false });
    assert.equal(r.status, 401);
    assert.equal(r.out.code, "UNAUTHORIZED");
    assert.equal(await exists(body.imgSrc), true);
    assert.equal(await count(), 0);
  });

  it("list is an array, guest-cacheable and newest first", async (t) => {
    await setup(t);
    const empty = await call(list, "GET", "/api/products", { auth: false });
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.out.data, []);
    assert.equal(empty.res.headers.get("cache-control"), "public, max-age=0, must-revalidate");
    assert.ok(empty.res.headers.get("vercel-cdn-cache-control"));
    for (const a of ["L1", "L2", "L3"]) assert.equal((await post(await valid(a))).status, 201);
    assert.deepEqual((await getList()).map((p) => p.abbr), ["L3", "L2", "L1"]);
  });

  it("delete: bad id 400, missing 404, existing removed, auth required", async (t) => {
    await setup(t);
    const del = (id, o) => call(remove, "DELETE", "/api/products/" + id, { id, ...o });
    assert.equal((await del("nope")).status, 400);
    assert.equal((await del("00000000-0000-0000-0000-000000000000")).status, 404);
    assert.equal((await del("00000000-0000-0000-0000-000000000000")).out.message, "Product not found");
    const p = (await post(await valid("R1"))).out.data;
    assert.equal((await del(p._id, { auth: false })).status, 401);
    assert.equal((await del(p._id)).status, 200);
    assert.equal((await getList()).length, 0);
  });

  it("seed script inserts the defaults once and refuses in production", async (t) => {
    await setup(t);
    const run = (env) =>
      promisify(execFile)(process.execPath, ["scripts/seed-products.mjs"], {
        env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL, ...env },
      });
    await run({});
    const got = await getList();
    assert.equal(got.length, 2);
    const by = Object.fromEntries(got.map((p) => [p.abbr, p]));
    assert.equal(by.SWP.badge, "BESTSELLER");
    assert.equal(by.ASA.category, "coating");
    assert.equal(by.SWP.featured, true);
    assert.equal(by.ASA.gallery.length, 2);
    await run({});
    assert.equal((await getList()).length, 2, "seed ran on a non-empty table");
    await pool.query("TRUNCATE products");
    await assert.rejects(run({ APP_ENV: "production" }));
    assert.equal(await count(), 0);
  });
});
