import { describe, it, after } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const { createDevice, updateDevice, translateDevice } = await import("./devicesWrite.ts");
const { newToken } = await import("../auth.ts");
const { createUser } = await import("../users.ts");
const { newTestDb } = await import("../testdb.ts");
const { getPool } = await import("../db.ts");
const { presignUpload, publicUrl } = await import("../media.ts");
const { setTranslator } = await import("../devices/translation.ts");
const { discardImage, imageInUse } = await import("../devices/media.ts");
const { hooks } = await import("../devices/write.ts");

const fake = { calls: 0, texts: 0, fail: false };
setTranslator({
  async translate(texts) {
    fake.calls++;
    if (fake.fail) return { out: texts.map(() => ""), error: new Error("translate boom") };
    return {
      out: texts.map((s) => {
        if (s.trim() === "") return "";
        fake.texts++;
        return "EN:" + s;
      }),
      error: null,
    };
  },
});

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const MISSING = "11111111-1111-1111-1111-111111111111";
let cookie = "";
let pool;

async function upload(body = PNG, name = "pic.png", type = "image/png") {
  const r = await presignUpload({ folder: "devices", filename: name, contentType: type, size: body.length });
  const res = await fetch(r.uploadUrl, { method: "PUT", headers: { "Content-Type": type }, body });
  assert.equal(res.status, 200, await res.text());
  return r.publicUrl;
}
const exists = async (url) => (await fetch(url)).status === 200;

async function setup(t) {
  pool = await newTestDb(t);
  const u = await createUser({ username: "admin", email: "a@x.com", passwordHash: "x", isActive: true });
  cookie = "jwt=" + (await newToken(u.id, process.env.JWT_SECRET, new Date()));
  fake.calls = 0;
  fake.texts = 0;
  fake.fail = false;
  hooks.beforeWrite = undefined;
  t.mock.method(console, "error", () => {}); // failed translations and cleanups are logged
}

const category = async (name, specType = null) =>
  (await pool.query("INSERT INTO device_categories (name_vi, name_en, spec_type) VALUES ($1, $1, $2) RETURNING id", [name, specType])).rows[0].id;
const brand = async (name = "DefaultBrand") => (await pool.query("INSERT INTO brands (name) VALUES ($1) RETURNING id", [name])).rows[0].id;
const deviceCount = async () => Number((await pool.query("SELECT count(*) FROM devices")).rows[0].count);

// Calls a route like the router would: urlencoded fields, or multipart when asked.
async function call(fn, method, path, { fields, auth = true, id, multipart = false } = {}) {
  const headers = {};
  if (auth) headers.cookie = cookie;
  let body;
  if (fields) {
    if (multipart) {
      body = new FormData();
      for (const [k, v] of Object.entries(fields)) body.append(k, v);
    } else {
      body = new URLSearchParams(fields);
    }
  }
  const res = await fn(new Request("http://x" + path, { method, headers, body }), { params: Promise.resolve(id ? { id } : {}) });
  return { res, status: res.status, out: await res.json() };
}
const create = (fields, o) => call(createDevice, "POST", "/api/devices", { fields, ...o });
const update = (id, fields, o) => call(updateDevice, "PUT", "/api/devices/" + id, { fields, id, ...o });
const retranslate = (id, o) => call(translateDevice, "POST", "/x", { id, ...o });

const baseFields = async (cat, extra = {}) => ({
  nameVi: "may", costPrice: "100", category: cat, brand: await brand("B" + Math.random()), imageUrl: await upload(), ...extra,
});
async function makeDevice(cat, extra) {
  const r = await create(await baseFields(cat, extra));
  assert.equal(r.status, 201, JSON.stringify(r.out));
  return r.out.data;
}

describe("device write routes", { skip: !process.env.TEST_DATABASE_URL }, () => {
  after(() => getPool().end());

  it("validation collects all fields and does nothing else", async (t) => {
    await setup(t);
    const { status, out } = await create({ nameVi: "", costPrice: "-1", category: "bad" });
    assert.equal(status, 400);
    assert.equal(out.code, "VALIDATION_FAILED");
    for (const k of ["nameVi", "costPrice", "category", "brand", "image"]) assert.ok(out.fields[k], k);
    assert.equal(out.fields.image, "Vui lòng chọn ảnh thiết bị.");
    assert.equal(fake.calls, 0);
  });

  it("price must be a whole number in range; verify and translate never run", async (t) => {
    await setup(t);
    const c = await category("A");
    for (const p of ["-1", "1000000000001", "abc", "1.5"]) {
      const f = await baseFields(c, { costPrice: p });
      const { status, out } = await create(f);
      assert.equal(status, 400, p);
      assert.ok(out.fields.costPrice, p);
      assert.equal(await exists(f.imageUrl), true); // not touched
    }
    assert.equal(fake.calls, 0);
    assert.equal(await deviceCount(), 0);
  });

  it("empty price means no price", async (t) => {
    await setup(t);
    const c = await category("A");
    const d = await makeDevice(c, { costPrice: "" });
    assert.equal(d.price, 0);
    assert.equal("costPrice" in d, false);
  });

  it("unknown or malformed ids", async (t) => {
    await setup(t);
    const c = await category("A");
    const f = await baseFields(c);
    assert.equal((await update("nope", f)).status, 400);
    assert.equal((await update("nope", f)).out.code, "INVALID_ID");
    assert.equal((await retranslate("nope")).status, 400);
    assert.equal((await update(MISSING, f)).status, 404);
    assert.equal((await update(MISSING, f)).out.code, "DEVICE_NOT_FOUND");
    assert.equal((await retranslate(MISSING)).status, 404);
    const bad = await create(await baseFields("not-a-uuid"));
    assert.equal(bad.status, 400);
    assert.ok(bad.out.fields.category);
    assert.equal((await create(await baseFields(MISSING))).status, 400);
    const d = await makeDevice(c);
    assert.equal((await update(d._id, await baseFields(MISSING))).status, 400);
    assert.equal(fake.calls, 1, "only makeDevice translated");
  });

  it("writes require login", async (t) => {
    await setup(t);
    const c = await category("A");
    const d = await makeDevice(c);
    const f = await baseFields(c);
    const calls = fake.calls;
    for (const r of [await create(f, { auth: false }), await update(d._id, f, { auth: false }), await retranslate(d._id, { auth: false })]) {
      assert.equal(r.status, 401);
      assert.equal(r.out.code, "UNAUTHORIZED");
    }
    assert.equal(fake.calls, calls);
    assert.equal(await exists(f.imageUrl), true);
    assert.equal(await deviceCount(), 1);
  });

  it("create translates, ignores English input, returns costPrice, never caches", async (t) => {
    await setup(t);
    const c = await category("A");
    const f = await baseFields(c, { nameVi: "Máy bơm", shortDescVi: "Bền", descriptionVi: "", nameEn: "ignored", shortDescEn: "ignored" });
    const { res, status, out } = await create(f, { multipart: true });
    assert.equal(status, 201);
    assert.equal(out.data.nameEn, "EN:Máy bơm");
    assert.equal(out.data.shortDescEn, "EN:Bền");
    assert.equal(out.data.descriptionEn, "");
    assert.equal(out.data.enStatus, "ok");
    assert.equal(out.data.costPrice, 100);
    assert.equal(out.data.imgSrc, f.imageUrl);
    assert.equal(out.data.brand._id, f.brand);
    assert.equal(out.warnings, undefined);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal((await pool.query("SELECT created_by FROM devices")).rows[0].created_by !== null, true);
  });

  it("translation failure still saves, then retranslate fixes it", async (t) => {
    await setup(t);
    const c = await category("A");
    fake.fail = true;
    const { status, out } = await create(await baseFields(c));
    assert.equal(status, 201);
    assert.equal(out.data.nameEn, "");
    assert.equal(out.data.enStatus, "failed");
    assert.equal(out.warnings.length, 1);
    assert.equal(out.warnings[0].code, "TRANSLATION_FAILED");
    fake.fail = false;
    const r = await retranslate(out.data._id);
    assert.equal(r.status, 200);
    assert.equal(r.out.data.nameEn, "EN:may");
    assert.equal(r.out.data.enStatus, "ok");
    assert.equal(r.out.data.costPrice, 100);
  });

  it("retranslate keeps existing English when the provider fails", async (t) => {
    await setup(t);
    const c = await category("A");
    const d = await makeDevice(c);
    fake.fail = true;
    const r = await retranslate(d._id);
    assert.equal(r.status, 200);
    assert.equal(r.out.data.nameEn, "EN:may");
    assert.equal(r.out.warnings.length, 1);
  });

  it("update translates only changed fields, and retries failed ones", async (t) => {
    await setup(t);
    const c = await category("A");
    const f = await baseFields(c);
    const d = await makeDevice(c, { brand: f.brand });
    const base = fake.texts;
    const f2 = { ...f, imageUrl: "", shortDescVi: "mô tả mới" };
    const r = await update(d._id, f2);
    assert.equal(r.status, 200);
    assert.equal(fake.texts, base + 1);
    assert.equal(r.out.data.nameEn, "EN:may");
    assert.equal(r.out.data.shortDescEn, "EN:mô tả mới");
    await update(d._id, f2);
    assert.equal(fake.texts, base + 1, "an unchanged update must not re-translate");

    fake.fail = true;
    const failed = await makeDevice(c, { nameVi: "khac" });
    assert.equal(failed.enStatus, "failed");
    fake.fail = false;
    const fixed = await update(failed._id, { ...f, nameVi: "khac", imageUrl: "" });
    assert.equal(fixed.out.data.nameEn, "EN:khac");
    assert.equal(fixed.out.data.enStatus, "ok");
  });

  it("brand is required and must exist", async (t) => {
    await setup(t);
    const c = await category("A");
    for (const b of ["", "not-a-uuid", MISSING]) {
      const { status, out } = await create({ ...(await baseFields(c)), brand: b });
      assert.equal(status, 400, b);
      assert.equal(out.code, "VALIDATION_FAILED");
      assert.ok(out.fields.brand, b);
    }
    const d = await makeDevice(c);
    assert.ok(d.brand._id && d.brand.name);
    const r = await update(d._id, { nameVi: "may", category: c, brand: "" });
    assert.equal(r.status, 400);
    assert.ok(r.out.fields.brand);
  });

  it("update without imageUrl keeps the image; same url keeps and discards nothing; new url replaces and discards the old", async (t) => {
    await setup(t);
    const c = await category("A");
    const f = await baseFields(c);
    const d = await makeDevice(c, { brand: f.brand, imageUrl: f.imageUrl });
    const { imageUrl, ...noImg } = f;
    let r = await update(d._id, { ...noImg, nameVi: "moi", costPrice: "250" });
    assert.equal(r.status, 200);
    assert.equal(r.out.data.imgSrc, d.imgSrc);
    assert.equal(r.out.data.nameVi, "moi");
    assert.equal(r.out.data.price, 250);
    assert.equal(await exists(d.imgSrc), true);

    r = await update(d._id, { ...f, imageUrl: d.imgSrc });
    assert.equal(r.status, 200);
    assert.equal(r.out.data.imgSrc, d.imgSrc);
    assert.equal(await exists(d.imgSrc), true);

    const fresh = await upload();
    r = await update(d._id, { ...f, imageUrl: fresh });
    assert.equal(r.status, 200);
    assert.equal(r.out.data.imgSrc, fresh);
    assert.equal(await exists(fresh), true);
    assert.equal(await exists(d.imgSrc), false);
  });

  it("an old image still used by another device is kept", async (t) => {
    await setup(t);
    const c = await category("A");
    const f = await baseFields(c);
    const d = await makeDevice(c, { brand: f.brand, imageUrl: f.imageUrl });
    await pool.query("INSERT INTO devices (name_vi, category_id, img_src) VALUES ('twin', $1, $2)", [c, d.imgSrc]);
    const r = await update(d._id, { ...f, imageUrl: await upload() });
    assert.equal(r.status, 200);
    assert.equal(await exists(d.imgSrc), true);
  });

  it("imageUrl must be one of our devices/ uploads (field image)", async (t) => {
    await setup(t);
    const c = await category("A");
    for (const url of [
      "https://evil.example/greentech/devices/a.png",
      publicUrl("products/a.png"),
      publicUrl("devices/../products/a.png"),
      publicUrl("devices/does-not-exist.png"),
      "/uploads/devices/a.png",
    ]) {
      const { status, out } = await create(await baseFields(c, { imageUrl: url }));
      assert.equal(status, 400, url);
      assert.equal(out.code, "VALIDATION_FAILED");
      assert.ok(out.fields.image, url);
    }
    assert.equal(fake.calls, 0);
    assert.equal(await deviceCount(), 0);
  });

  it("an object with PDF bytes is rejected and deleted", async (t) => {
    await setup(t);
    const c = await category("A");
    const url = await upload(Buffer.from("%PDF-1.4 not an image at all"));
    const { status, out } = await create(await baseFields(c, { imageUrl: url }));
    assert.equal(status, 415);
    assert.equal(out.code, "FILE_TYPE_NOT_ALLOWED");
    assert.equal(await exists(url), false);
    assert.equal(fake.calls, 0);
    assert.equal(await deviceCount(), 0);
    // on update the same object is refused before any write
    const d = await makeDevice(c);
    const pdf = await upload(Buffer.from("%PDF-1.4 not an image at all"));
    const r = await update(d._id, { ...(await baseFields(c)), imageUrl: pdf });
    assert.equal(r.status, 415);
    assert.equal(await exists(pdf), false);
    assert.equal(await exists(d.imgSrc), true);
  });

  it("DB failure after verify deletes the uploaded object (create)", async (t) => {
    await setup(t);
    const c = await category("A");
    const f = await baseFields(c);
    hooks.beforeWrite = async () => { // the category is trashed between validation and the insert
      await pool.query("UPDATE device_categories SET deleted_at = now() WHERE id = $1", [c]);
    };
    const { status, out } = await create(f);
    assert.equal(status, 409);
    assert.equal(out.code, "CATEGORY_DELETED");
    assert.equal(await exists(f.imageUrl), false);
    assert.equal(await deviceCount(), 0);
  });

  it("DB failure on update discards only the new upload", async (t) => {
    await setup(t);
    const c = await category("A");
    const other = await category("Other");
    const f = await baseFields(c);
    const d = await makeDevice(c, { brand: f.brand, imageUrl: f.imageUrl });
    const fresh = await upload();
    hooks.beforeWrite = async () => {
      await pool.query("UPDATE device_categories SET deleted_at = now() WHERE id = $1", [other]);
    };
    const r = await update(d._id, { ...f, category: other, imageUrl: fresh });
    assert.equal(r.status, 409);
    assert.equal(r.out.code, "CATEGORY_DELETED");
    assert.equal(await exists(fresh), false);
    assert.equal(await exists(d.imgSrc), true);
  });

  it("a duplicate brand+name conflict deletes the uploaded object", async (t) => {
    await setup(t);
    const c = await category("A");
    const f = await baseFields(c);
    await makeDevice(c, { brand: f.brand });
    const fresh = await upload();
    const r = await create({ ...f, imageUrl: fresh });
    assert.equal(r.status, 409);
    assert.equal(r.out.code, "CONFLICT");
    assert.equal(await exists(fresh), false);
  });

  it("a failed write never deletes an image another device uses", async (t) => {
    await setup(t);
    const c = await category("A");
    const owner = await makeDevice(c);
    hooks.beforeWrite = async () => {
      await pool.query("UPDATE device_categories SET deleted_at = now() WHERE id = $1", [c]);
    };
    const r = await create(await baseFields(c, { imageUrl: owner.imgSrc, nameVi: "other" }));
    assert.equal(r.status, 409);
    assert.equal(await exists(owner.imgSrc), true);
  });

  it("inverter category needs specs; moving out removes them, moving back re-creates them", async (t) => {
    await setup(t);
    const inv = await category("Biến tần", "inverter");
    const other = await category("Phụ kiện");
    const f = await baseFields(inv);
    let r = await create(f);
    assert.equal(r.status, 400);
    for (const k of ["powerKw", "phase", "inverterType", "modelCode"]) assert.ok(r.out.fields[k], k);
    assert.equal(r.out.fields.nameVi, undefined);

    for (const p of ["0", "0.004", "abc", "1e9"]) {
      r = await create({ ...f, modelCode: "X", powerKw: p, phase: "1 pha", inverterType: "Hybrid" });
      assert.equal(r.status, 400, p);
      assert.ok(r.out.fields.powerKw, p);
    }
    assert.equal(await exists(f.imageUrl), true);

    const valid = { ...f, modelCode: "S6-EH3P5K", powerKw: "5.5", phase: " 3 pha áp thấp ", inverterType: " Hybrid " };
    r = await create(valid);
    assert.equal(r.status, 201, JSON.stringify(r.out));
    const d = r.out.data;
    assert.deepEqual(d.specs, { powerKw: 5.5, phase: "3 pha áp thấp", inverterType: "Hybrid" });

    r = await update(d._id, { ...f, category: other, nameVi: "Solis 5K", imageUrl: "" });
    assert.equal(r.status, 200, JSON.stringify(r.out));
    assert.equal(r.out.data.specs, null);
    assert.equal(Number((await pool.query("SELECT count(*) FROM inverter_specs WHERE device_id = $1", [d._id])).rows[0].count), 0);

    r = await update(d._id, { ...f, category: inv, modelCode: "S6-EH3P5K", powerKw: "6", phase: "1 pha", inverterType: "Hòa lưới", imageUrl: "" });
    assert.equal(r.status, 200, JSON.stringify(r.out));
    assert.deepEqual(r.out.data.specs, { powerKw: 6, phase: "1 pha", inverterType: "Hòa lưới" });
  });

  it("inverter names are composed from the code and never translated", async (t) => {
    await setup(t);
    const inv = await category("Biến tần", "inverter");
    const f = await baseFields(inv, {
      nameVi: "ignored for inverters", modelCode: "  SUN-5K-G05P1-EU-AM2 ", powerKw: "6,5", phase: "1 pha", inverterType: "Off-grid",
    });
    const name = (await pool.query("SELECT name FROM brands WHERE id = $1", [f.brand])).rows[0].name;
    let r = await create(f);
    assert.equal(r.status, 201, JSON.stringify(r.out));
    assert.equal(r.out.data.modelCode, "SUN-5K-G05P1-EU-AM2");
    assert.equal(r.out.data.nameVi, `Biến tần Độc lập ${name} 6,5kW SUN-5K-G05P1-EU-AM2`);
    assert.equal(r.out.data.nameEn, `Off-grid Inverter ${name} 6.5kW SUN-5K-G05P1-EU-AM2`);
    assert.equal(fake.texts, 0);

    r = await update(r.out.data._id, { ...f, modelCode: "SUN-6K", powerKw: "6", imageUrl: "" });
    assert.equal(r.out.data.nameVi, `Biến tần Độc lập ${name} 6kW SUN-6K`);
    assert.equal(r.out.data.nameEn, `Off-grid Inverter ${name} 6kW SUN-6K`);
    r = await retranslate(r.out.data._id);
    assert.equal(r.out.data.nameEn, `Off-grid Inverter ${name} 6kW SUN-6K`);
  });

  it("a body that is not a form is a bad request", async (t) => {
    await setup(t);
    const res = await createDevice(
      new Request("http://x/api/devices", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: "{}" }),
      { params: Promise.resolve({}) },
    );
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, "BAD_REQUEST");
  });

  // discardImage (port of media_test.go)
  it("skips shared (even trashed) and empty URLs, deletes unreferenced ones, swallows failures", async (t) => {
    await setup(t);
    const c = await category("A");
    const shared = await upload();
    const unref = await upload();
    await pool.query("INSERT INTO devices (name_vi, category_id, img_src, deleted_at) VALUES ('trashed user', $1, $2, now())", [c, shared]);
    await discardImage(shared);
    assert.equal(await exists(shared), true);
    await discardImage("");
    await discardImage("  ");
    await discardImage(unref);
    assert.equal(await exists(unref), false);
    await discardImage("https://evil.example/devices/x.png"); // not ours: ignored, no error
    await discardImage(publicUrl("devices/never-existed.png")); // already gone: no error
  });

  it("imageInUse", async (t) => {
    await setup(t);
    const c = await category("A");
    const url = publicUrl("devices/x.png");
    assert.equal(await imageInUse(url), false);
    await pool.query("INSERT INTO devices (name_vi, category_id, img_src) VALUES ('d', $1, $2)", [c, url]);
    assert.equal(await imageInUse(url), true);
  });
});
