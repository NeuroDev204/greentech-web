import { describe, it, after } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const trash = await import("./trash.ts");
const { updateDevice } = await import("./devicesWrite.ts");
const { get: getDevice, list: listDevices } = await import("./devicesRead.ts");
const { remove: removeCategory, restore: restoreCategory } = await import("./categories.ts");
const { referencedImageUrls } = await import("../devices/trash.ts");
const { newToken } = await import("../auth.ts");
const { createUser } = await import("../users.ts");
const { newTestDb } = await import("../testdb.ts");
const { getPool } = await import("../db.ts");
const { presignUpload } = await import("../media.ts");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const MISSING = "11111111-1111-1111-1111-111111111111";
let pool;
let cookie = "";

async function upload() {
  const r = await presignUpload({ folder: "devices", filename: "pic.png", contentType: "image/png", size: PNG.length });
  const res = await fetch(r.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/png" }, body: PNG });
  assert.equal(res.status, 200, await res.text());
  return r.publicUrl;
}
const exists = async (url) => (await fetch(url)).status === 200;

async function setup(t) {
  pool = await newTestDb(t);
  const u = await createUser({ username: "admin", email: "a@x.com", passwordHash: "x", isActive: true });
  cookie = "jwt=" + (await newToken(u.id, process.env.JWT_SECRET, new Date()));
  t.mock.method(console, "error", () => {});
}
const category = async (name) => (await pool.query("INSERT INTO device_categories (name_vi, name_en) VALUES ($1, $1) RETURNING id", [name])).rows[0].id;
const device = async (cat, name = "may", img = "http://m/devices/x.png") =>
  (await pool.query("INSERT INTO devices (name_vi, category_id, img_src, cost_price) VALUES ($1,$2,$3,100) RETURNING id, img_src", [name, cat, img])).rows[0];

async function call(fn, method, path, { id, auth = true, fields } = {}) {
  const res = await fn(
    new Request("http://x" + path, { method, headers: auth ? { cookie } : {}, body: fields ? new URLSearchParams(fields) : undefined }),
    { params: Promise.resolve(id ? { id } : {}) },
  );
  return { res, status: res.status, out: await res.json() };
}
const del = (id, o) => call(trash.removeDevice, "DELETE", "/api/devices/" + id, { id, ...o });
const restore = (id, o) => call(trash.restoreFromTrash, "POST", "/api/devices/" + id + "/restore", { id, ...o });
const purge = (id, o) => call(trash.purge, "DELETE", "/api/devices/" + id + "/purge", { id, ...o });
const trashList = (qs = "", o) => call(trash.listTrash, "GET", "/api/devices/trash" + qs, o);
const count = async (id) => Number((await pool.query("SELECT count(*) FROM devices WHERE id = $1", [id])).rows[0].count);

describe("device trash routes", { skip: !process.env.TEST_DATABASE_URL }, () => {
  after(() => getPool().end());

  it("soft delete hides the device everywhere and keeps the image", async (t) => {
    await setup(t);
    const c = await category("A");
    const d = await device(c, "may", await upload());
    const r = await del(d.id);
    assert.equal(r.status, 200);
    assert.equal(r.out.message, "Device moved to trash");
    assert.equal(r.res.headers.get("cache-control"), "private, no-store");
    const l = await call(listDevices, "GET", "/api/devices");
    assert.equal(l.out.data.total, 0);
    assert.deepEqual(l.out.data.items, []);
    assert.equal((await call(getDevice, "GET", "/api/devices/" + d.id, { id: d.id, auth: false })).status, 404);
    const tp = (await trashList()).out.data;
    assert.equal(tp.total, 1);
    assert.equal(tp.items[0]._id, d.id);
    assert.ok(tp.items[0].deletedAt);
    assert.equal(tp.items[0].categoryDeleted, false);
    assert.equal(tp.items[0].costPrice, 100);
    const b = (await pool.query("INSERT INTO brands (name) VALUES ('B') RETURNING id")).rows[0].id;
    const u = await call(updateDevice, "PUT", "/api/devices/" + d.id, { id: d.id, fields: { nameVi: "x", category: c, brand: b } });
    assert.equal(u.status, 404);
    assert.equal(u.out.code, "DEVICE_NOT_FOUND");
    assert.equal((await del(d.id)).status, 404);
    assert.equal(await exists(d.img_src), true);
  });

  it("restore needs an active category", async (t) => {
    await setup(t);
    const c = await category("Biến tần");
    const d = await device(c);
    await del(d.id);
    const rc = await call(removeCategory, "DELETE", "/api/device-categories/" + c, { id: c });
    assert.equal(rc.status, 200, JSON.stringify(rc.out));
    const r = await restore(d.id);
    assert.equal(r.status, 409);
    assert.equal(r.out.code, "CATEGORY_DELETED");
    assert.equal(r.out.details.categoryId, c);
    const tp = (await trashList()).out.data;
    assert.equal(tp.items.length, 1);
    assert.equal(tp.items[0].categoryDeleted, true);
    assert.equal((await call(restoreCategory, "POST", "/x", { id: c })).status, 200);
    const ok = await restore(d.id);
    assert.equal(ok.status, 200, JSON.stringify(ok.out));
    assert.equal(ok.out.message, "Device restored");
    assert.equal(ok.out.data.costPrice, 100);
    assert.equal((await call(listDevices, "GET", "/api/devices")).out.data.total, 1);
  });

  it("restoring a live device is 409, a missing one 404", async (t) => {
    await setup(t);
    const d = await device(await category("A"));
    const r = await restore(d.id);
    assert.equal(r.status, 409);
    assert.equal(r.out.code, "NOT_IN_TRASH");
    assert.equal((await restore(MISSING)).status, 404);
  });

  it("purge deletes the row and its unreferenced image", async (t) => {
    await setup(t);
    const c = await category("A");
    const d = await device(c, "may", await upload());
    const live = await device(c, "may 2");
    const p0 = await purge(live.id);
    assert.equal(p0.status, 409);
    assert.equal(p0.out.code, "NOT_IN_TRASH");
    await del(d.id);
    const p = await purge(d.id);
    assert.equal(p.status, 200);
    assert.equal(p.out.message, "Device permanently deleted");
    assert.equal(await count(d.id), 0);
    assert.equal(await exists(d.img_src), false);
    assert.equal((await purge(d.id)).status, 404);
  });

  it("purge keeps an image another device still uses", async (t) => {
    await setup(t);
    const c = await category("A");
    const url = await upload();
    const d = await device(c, "may", url);
    await device(c, "twin", url);
    await del(d.id);
    assert.equal((await purge(d.id)).status, 200);
    assert.equal(await count(d.id), 0);
    assert.equal(await exists(url), true);
  });

  it("trash search, pagination and validation", async (t) => {
    await setup(t);
    const c = await category("A");
    for (const name of ["Máy bơm", "Đèn"]) await del((await device(c, name)).id);
    const q = (await trashList("?q=may")).out.data;
    assert.equal(q.items.length, 1);
    assert.equal(q.items[0].nameVi, "Máy bơm");
    assert.equal(q.total, 1);
    const pg = (await trashList("?pageSize=1&page=2")).out.data;
    assert.equal(pg.items.length, 1);
    assert.equal(pg.total, 2);
    assert.equal(pg.totalPages, 2);
    assert.equal((await trashList()).out.data.pageSize, 20);
    const bad = await trashList("?page=0");
    assert.equal(bad.status, 400);
    assert.equal(bad.out.code, "INVALID_QUERY");
  });

  it("every trash route needs login", async (t) => {
    await setup(t);
    const results = [await trashList("", { auth: false }), await restore(MISSING, { auth: false }), await purge(MISSING, { auth: false }), await del(MISSING, { auth: false })];
    for (const r of results) {
      assert.equal(r.status, 401);
      assert.equal(r.res.headers.get("cache-control"), "private, no-store");
    }
  });

  it("malformed ids are INVALID_ID", async (t) => {
    await setup(t);
    for (const r of [await del("nope"), await restore("nope"), await purge("nope")]) {
      assert.equal(r.status, 400);
      assert.equal(r.out.code, "INVALID_ID");
    }
  });

  it("referencedImageUrls lists devices (trashed too), product images and galleries", async (t) => {
    await setup(t);
    const c = await category("A");
    await pool.query("INSERT INTO devices (name_vi, category_id, img_src, deleted_at) VALUES ('d', $1, 'http://m/devices/trashed.png', now())", [c]);
    await pool.query(`INSERT INTO products (abbr, name_vi, name_en, category, img_src, gallery)
      VALUES ('P1', 'p', 'p', 'removal', 'http://m/products/main.png', ARRAY['http://m/products/g1.png'])`);
    const refs = await referencedImageUrls();
    for (const want of ["http://m/devices/trashed.png", "http://m/products/main.png", "http://m/products/g1.png"]) assert.ok(refs.includes(want), want);
  });
});
