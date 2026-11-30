import { describe, it, after } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const cat = await import("./categories.ts");
const { newToken } = await import("../auth.ts");
const { createUser } = await import("../users.ts");
const { newTestDb } = await import("../testdb.ts");
const { getPool } = await import("../db.ts");
const { setTranslator } = await import("../devices/translation.ts");

const fake = { calls: 0, fail: false };
setTranslator({
  async translate(texts) {
    fake.calls++;
    if (fake.fail) return { out: texts.map(() => ""), error: new Error("boom") };
    return { out: texts.map((s) => "EN:" + s), error: null };
  },
});

const ctxFor = (id) => ({ params: Promise.resolve(id ? { id } : {}) });
let cookie = "";

async function setup(t) {
  const pool = await newTestDb(t);
  const u = await createUser({ username: "admin", email: "admin@x.com", passwordHash: "x", isActive: true });
  cookie = "jwt=" + (await newToken(u.id, process.env.JWT_SECRET, new Date()));
  fake.calls = 0;
  fake.fail = false;
  return pool;
}

// Calls a route like the router would; auth adds the session cookie.
async function call(fn, method, path, { body, auth = true, id } = {}) {
  const headers = {};
  if (auth) headers.cookie = cookie;
  const res = await fn(
    new Request("http://x" + path, { method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }),
    ctxFor(id),
  );
  return { res, status: res.status, out: await res.json() };
}

const mk = async (name) => (await call(cat.create, "POST", "/api/device-categories", { body: { nameVi: name } })).out.data;
const insertDevice = (pool, catId, name, trashed = false) =>
  pool.query(`INSERT INTO devices (name_vi, category_id, deleted_at) VALUES ($1, $2, ${trashed ? "now()" : "NULL"})`, [name, catId]);

describe("category routes", { skip: !process.env.TEST_DATABASE_URL }, () => {
  after(() => getPool().end());

  it("create translates", async (t) => {
    await setup(t);
    const { status, out } = await call(cat.create, "POST", "/api/device-categories", { body: { nameVi: "Biến tần", nameEn: "ignored" } });
    assert.equal(status, 201);
    assert.equal(out.data.nameEn, "EN:Biến tần");
    assert.equal(out.data.enStatus, "ok");
    assert.equal(out.warnings, undefined);
  });

  it("translation failure still saves, then retranslate fixes it", async (t) => {
    await setup(t);
    fake.fail = true;
    t.mock.method(console, "error", () => {}); // the failed translation is logged
    const { status, out } = await call(cat.create, "POST", "/api/device-categories", { body: { nameVi: "Biến tần" } });
    assert.equal(status, 201);
    assert.equal(out.data.nameEn, "");
    assert.equal(out.data.enStatus, "failed");
    assert.equal(out.warnings.length, 1);
    assert.equal(out.warnings[0].code, "TRANSLATION_FAILED");
    fake.fail = false;
    const r = await call(cat.translate, "POST", "/x", { id: out.data._id });
    assert.equal(r.status, 200);
    assert.equal(r.out.data.nameEn, "EN:Biến tần");
    assert.equal(r.out.data.enStatus, "ok");
  });

  it("update translates only when the name changed", async (t) => {
    await setup(t);
    const c = await mk("A");
    const base = fake.calls;
    assert.equal((await call(cat.update, "PUT", "/x", { id: c._id, body: { nameVi: "A" } })).status, 200);
    assert.equal(fake.calls, base);
    const r = await call(cat.update, "PUT", "/x", { id: c._id, body: { nameVi: "B" } });
    assert.equal(r.status, 200);
    assert.equal(r.out.data.nameEn, "EN:B");
    assert.equal(fake.calls, base + 1);
  });

  it("validation fields and invalid json", async (t) => {
    await setup(t);
    for (const name of ["", "   ", "a".repeat(101)]) {
      const { status, out } = await call(cat.create, "POST", "/x", { body: { nameVi: name } });
      assert.equal(status, 400, name);
      assert.equal(out.code, "VALIDATION_FAILED");
      assert.ok(out.fields.nameVi);
    }
    const bad = await call(cat.create, "POST", "/x", { body: "{not json" });
    assert.equal(bad.status, 400);
    assert.equal(bad.out.code, "INVALID_JSON");
  });

  it("soft delete, trash, restore clash, restore, purge", async (t) => {
    const pool = await setup(t);
    const c = await mk("A");
    assert.equal((await call(cat.remove, "DELETE", "/x", { id: c._id })).status, 200);
    const l = await call(cat.list, "GET", "/api/device-categories", { auth: false });
    assert.equal(l.out.data.length, 0);
    const tr = await call(cat.trash, "GET", "/x");
    assert.equal(tr.status, 200);
    assert.equal(tr.out.data.length, 1);
    assert.equal(tr.out.data[0]._id, c._id);
    assert.ok(tr.out.data[0].deletedAt);
    const up = await call(cat.update, "PUT", "/x", { id: c._id, body: { nameVi: "X" } });
    assert.equal(up.status, 404);
    assert.equal(up.out.code, "CATEGORY_NOT_FOUND");
    const c2 = await mk("A"); // the trashed name is reusable
    const clash = await call(cat.restore, "POST", "/x", { id: c._id });
    assert.equal(clash.status, 409);
    assert.equal(clash.out.code, "CATEGORY_NAME_TAKEN");
    assert.ok(clash.out.message.includes("A"));
    assert.equal((await call(cat.remove, "DELETE", "/x", { id: c2._id })).status, 200);
    assert.equal((await call(cat.restore, "POST", "/x", { id: c._id })).status, 200);
    assert.equal((await call(cat.remove, "DELETE", "/x", { id: c._id })).status, 200);
    assert.equal((await call(cat.purge, "DELETE", "/x", { id: c._id })).status, 200);
    const n = await pool.query("SELECT count(*)::int AS n FROM device_categories WHERE id = $1", [c._id]);
    assert.equal(n.rows[0].n, 0);
  });

  it("delete with live devices is CATEGORY_HAS_DEVICES with details", async (t) => {
    const pool = await setup(t);
    const c = await mk("Biến tần");
    await insertDevice(pool, c._id, "d1");
    const { status, out } = await call(cat.remove, "DELETE", "/x", { id: c._id });
    assert.equal(status, 409);
    assert.equal(out.code, "CATEGORY_HAS_DEVICES");
    assert.equal(out.details.deviceCount, 1);
    assert.ok(out.message.includes("Biến tần"));
  });

  it("purge is blocked by trashed devices", async (t) => {
    const pool = await setup(t);
    const c = await mk("X");
    await insertDevice(pool, c._id, "old", true);
    assert.equal((await call(cat.remove, "DELETE", "/x", { id: c._id })).status, 200);
    const { status, out } = await call(cat.purge, "DELETE", "/x", { id: c._id });
    assert.equal(status, 409);
    assert.equal(out.code, "CATEGORY_HAS_TRASHED_DEVICES");
    assert.equal(out.details.deviceCount, 1);
    const tr = await call(cat.trash, "GET", "/x");
    assert.equal(tr.out.data[0].trashedDeviceCount, 1);
  });

  it("restore and purge of an active category are 409 NOT_IN_TRASH", async (t) => {
    await setup(t);
    const c = await mk("A");
    for (const fn of [cat.restore, cat.purge]) {
      const { status, out } = await call(fn, "POST", "/x", { id: c._id });
      assert.equal(status, 409);
      assert.equal(out.code, "NOT_IN_TRASH");
    }
  });

  it("admin routes require auth", async (t) => {
    await setup(t);
    const c = await mk("A");
    for (const [fn, id] of [[cat.trash], [cat.restore, c._id], [cat.purge, c._id], [cat.translate, c._id], [cat.create], [cat.update, c._id], [cat.remove, c._id]]) {
      const { status } = await call(fn, "POST", "/x", { auth: false, id });
      assert.equal(status, 401);
    }
  });

  it("bad ids are 400 INVALID_ID", async (t) => {
    await setup(t);
    for (const fn of [cat.update, cat.remove, cat.translate, cat.restore, cat.purge]) {
      const { status, out } = await call(fn, "POST", "/x", { id: "nope", body: { nameVi: "a" } });
      assert.equal(status, 400);
      assert.equal(out.code, "INVALID_ID");
    }
  });

  it("list counts live devices only", async (t) => {
    const pool = await setup(t);
    const c = await mk("A");
    await insertDevice(pool, c._id, "d1");
    await insertDevice(pool, c._id, "d2");
    await insertDevice(pool, c._id, "gone", true);
    const { out } = await call(cat.list, "GET", "/x", { auth: false });
    assert.equal(out.data.length, 1);
    assert.equal(out.data[0].deviceCount, 2);
  });

  it("markup is hidden from guests and shown with admin=1 plus cookie", async (t) => {
    await setup(t);
    const created = await call(cat.create, "POST", "/x", { body: { nameVi: "Biến tần", specType: "inverter", markup: 20 } });
    assert.equal(created.status, 201);
    assert.equal(created.out.data.specType, "inverter");
    assert.equal(created.out.data.markup, 20);

    const guest = await call(cat.list, "GET", "/api/device-categories", { auth: false });
    assert.equal(guest.res.headers.get("cache-control"), "public, max-age=0, must-revalidate");
    assert.equal(guest.res.headers.get("vercel-cdn-cache-control"), "max-age=60, stale-while-revalidate=86400");
    assert.equal(guest.out.data[0].specType, "inverter");
    assert.ok(!JSON.stringify(guest.out).includes("markup"));

    // a valid cookie without admin=1 is still a cacheable guest view
    const cookieGuest = await call(cat.list, "GET", "/api/device-categories");
    assert.equal(cookieGuest.res.headers.get("cache-control"), "public, max-age=0, must-revalidate");
    assert.ok(!JSON.stringify(cookieGuest.out).includes("markup"));

    const adm = await call(cat.list, "GET", "/api/device-categories?admin=1");
    assert.equal(adm.res.headers.get("cache-control"), "private, no-store");
    assert.equal(adm.res.headers.get("vercel-cdn-cache-control"), null);
    assert.equal(adm.out.data[0].markup, 20);

    const noCookie = await call(cat.list, "GET", "/api/device-categories?admin=1", { auth: false });
    assert.equal(noCookie.res.headers.get("cache-control"), "private, no-store");
    assert.ok(!JSON.stringify(noCookie.out).includes("markup"));
  });

  it("markup and specType validation, then update", async (t) => {
    await setup(t);
    const c = (await call(cat.create, "POST", "/x", { body: { nameVi: "Biến tần", specType: "inverter", markup: 20 } })).out.data;
    const bad = await call(cat.update, "PUT", "/x", { id: c._id, body: { nameVi: "Biến tần", markup: -1, specType: "solar" } });
    assert.equal(bad.status, 400);
    assert.equal(bad.out.code, "VALIDATION_FAILED");
    assert.ok(bad.out.fields.markup);
    assert.ok(bad.out.fields.specType);
    const upd = await call(cat.update, "PUT", "/x", { id: c._id, body: { nameVi: "Biến tần", markup: 12.5, specType: "inverter" } });
    assert.equal(upd.status, 200);
    assert.equal(upd.out.data.markup, 12.5);
    for (const markup of [1000.01, 20.555]) {
      const r = await call(cat.update, "PUT", "/x", { id: c._id, body: { nameVi: "Biến tần", markup } });
      assert.equal(r.status, 400);
      assert.ok(r.out.fields.markup);
    }
    const str = await call(cat.update, "PUT", "/x", { id: c._id, body: { nameVi: "Biến tần", markup: "20" } });
    assert.equal(str.out.code, "INVALID_JSON");
    const bat = await call(cat.create, "POST", "/x", { body: { nameVi: "Pin lưu trữ", specType: "battery" } });
    assert.equal(bat.status, 201);
    assert.equal(bat.out.data.specType, "battery");
    const dflt = await call(cat.create, "POST", "/x", { body: { nameVi: "Đèn" } });
    assert.equal(dflt.out.data.markup, 20);
  });
});
