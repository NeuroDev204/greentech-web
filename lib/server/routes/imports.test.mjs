import { describe, it, after } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const imports = await import("./imports.ts");
const { newToken } = await import("../auth.ts");
const { createUser } = await import("../users.ts");
const { newTestDb } = await import("../testdb.ts");
const { getPool } = await import("../db.ts");
const { buildXlsx, defaultHeaders, sampleRow } = await import("../catalogimport/xlsx.testutil.ts");

let pool;
let cookie = "";

async function setup(t) {
  pool = await newTestDb(t);
  const u = await createUser({ username: "admin", email: "a@x.com", passwordHash: "x", isActive: true });
  cookie = "jwt=" + (await newToken(u.id, process.env.JWT_SECRET, new Date()));
  t.mock.method(console, "error", () => {});
}

async function upload(fn, content, { filename = "prices.xlsx", auth = true, field = "file" } = {}) {
  const form = new FormData();
  if (content !== null) form.set(field, new File([content], filename));
  const res = await fn(new Request("http://x/api/imports/inverters/x", { method: "POST", headers: auth ? { cookie } : {}, body: form }), { params: Promise.resolve({}) });
  return { res, status: res.status, out: await res.json() };
}
const countDevices = async () => Number((await pool.query("SELECT count(*) FROM devices")).rows[0].count);

describe("inverter import routes", { skip: !process.env.TEST_DATABASE_URL }, () => {
  after(() => getPool().end());

  it("preview writes nothing", async (t) => {
    await setup(t);
    const xlsx = await buildXlsx([
      defaultHeaders,
      sampleRow(1, "Solis", "S6-5K", 5, "1 pha", "Hybrid", 10000000),
      sampleRow(2, "Luxpower", "LXP-10K", 10, "3 pha", "Hòa lưới", 20000000),
    ]);
    const r = await upload(imports.preview, xlsx);
    assert.equal(r.status, 200, JSON.stringify(r.out));
    assert.equal(r.out.success, true);
    assert.equal(r.out.message, "Import preview ready");
    assert.equal(r.out.data.created, 2);
    assert.equal(r.out.data.totalRows, 2);
    assert.deepEqual(r.out.data.errors, []);
    assert.deepEqual(r.out.data.priceChanges, []);
    assert.equal(r.res.headers.get("cache-control"), "private, no-store");
    assert.equal(await countDevices(), 0);
    assert.equal(Number((await pool.query("SELECT count(*) FROM brands")).rows[0].count), 0);
  });

  it("commit is all or nothing", async (t) => {
    await setup(t);
    const bad = await buildXlsx([
      defaultHeaders,
      sampleRow(1, "Solis", "S6-5K", 5, "1 pha", "Hybrid", 10000000),
      sampleRow(2, "Solis", "S6-BAD", 5, "1 pha", "Hybrid", -500),
    ]);
    const r = await upload(imports.commit, bad);
    assert.equal(r.status, 400);
    assert.equal(r.out.code, "VALIDATION_FAILED");
    assert.equal(r.out.message, "Tệp có lỗi dữ liệu, không có thay đổi nào được lưu.");
    assert.equal(r.out.details.report.errors.length, 1);
    assert.equal(r.out.details.report.errors[0].line, 3);
    assert.equal(r.out.details.report.created, 1);
    assert.equal(await countDevices(), 0);

    const good = await buildXlsx([defaultHeaders, sampleRow(1, "Solis", "S6-5K", 5, "1 pha", "Hybrid", 10000000)]);
    const ok = await upload(imports.commit, good);
    assert.equal(ok.status, 200, JSON.stringify(ok.out));
    assert.equal(ok.out.message, "Import committed successfully");
    assert.equal(ok.out.data.created, 1);
    assert.equal(ok.out.data.createdIds.length, 1);
    assert.equal(await countDevices(), 1);
  });

  it("commit reports an apply error (name clash) as VALIDATION_FAILED and rolls back", async (t) => {
    await setup(t);
    const first = await buildXlsx([defaultHeaders, sampleRow(1, "Solis", "S6-5K", 5, "1 pha", "Hybrid", 1)]);
    assert.equal((await upload(imports.commit, first)).status, 200);
    const clash = await buildXlsx([
      defaultHeaders,
      sampleRow(1, "Solis", "S6-7K", 7, "1 pha", "Hybrid", 1),
      sampleRow(2, "Solis", "Hybrid Solis S6-5K", 5, "1 pha", "Hybrid", 1),
    ]);
    const r = await upload(imports.commit, clash);
    assert.equal(r.status, 400);
    assert.equal(r.out.details.report.errors[0].line, 3);
    assert.equal(await countDevices(), 1);
  });

  it("both routes need login", async (t) => {
    await setup(t);
    const xlsx = await buildXlsx([defaultHeaders, sampleRow(1, "Solis", "S6-5K", 5, "1 pha", "Hybrid", 1)]);
    for (const fn of [imports.preview, imports.commit]) {
      const r = await upload(fn, xlsx, { auth: false });
      assert.equal(r.status, 401);
      assert.equal(r.res.headers.get("cache-control"), "private, no-store");
    }
  });

  it("composes English names without a translator", async (t) => {
    await setup(t);
    const xlsx = await buildXlsx([defaultHeaders, sampleRow(1, "Solis", "Hybrid Solis S6-EH1P5K-L-PLUS", 5, "1 pha", "Hybrid", 17490000)]);
    assert.equal((await upload(imports.commit, xlsx)).status, 200);
    const d = (await pool.query("SELECT name_vi, name_en, en_status FROM devices")).rows[0];
    assert.deepEqual([d.name_vi, d.name_en, d.en_status], [
      "Biến tần Hybrid Solis 5kW S6-EH1P5K-L-PLUS", "Hybrid Inverter Solis 5kW S6-EH1P5K-L-PLUS", "ok",
    ]);
  });

  it("a file over 4 MB is FILE_TOO_LARGE", async (t) => {
    await setup(t);
    const r = await upload(imports.preview, Buffer.alloc((4 << 20) + 1, 120));
    assert.equal(r.status, 413);
    assert.equal(r.out.code, "FILE_TOO_LARGE");
    assert.equal(r.out.message, "Tệp vượt quá dung lượng tối đa 4 MB.");
  });

  it("a declared body far over the cap is refused before reading it", async (t) => {
    await setup(t);
    const req = new Request("http://x/api/imports/inverters/preview", {
      method: "POST",
      headers: { cookie, "content-type": "multipart/form-data; boundary=x", "content-length": String((6 << 20) + 5) },
      body: "--x--",
    });
    const res = await imports.preview(req, { params: Promise.resolve({}) });
    assert.equal(res.status, 413);
  });

  it("non-xlsx bytes give VALIDATION_FAILED on the file field, not a 500", async (t) => {
    await setup(t);
    const r = await upload(imports.commit, Buffer.from("this is not a workbook"));
    assert.equal(r.status, 400);
    assert.equal(r.out.code, "VALIDATION_FAILED");
    assert.equal(r.out.message, "Không đọc được tệp Excel (.xlsx).");
    assert.equal(r.out.fields.file, "Không đọc được tệp Excel (.xlsx).");
  });

  it("missing file, wrong extension and a non-multipart body", async (t) => {
    await setup(t);
    const none = await upload(imports.preview, null);
    assert.equal(none.status, 400);
    assert.equal(none.out.fields.file, "Vui lòng chọn tệp Excel (.xlsx).");
    const ext = await upload(imports.preview, Buffer.from("x"), { filename: "prices.csv" });
    assert.equal(ext.status, 415);
    assert.equal(ext.out.code, "FILE_TYPE_NOT_ALLOWED");
    assert.equal(ext.out.message, "Chỉ hỗ trợ tệp Excel định dạng .xlsx.");
    const res = await imports.preview(new Request("http://x/p", { method: "POST", headers: { cookie }, body: "plain" }), { params: Promise.resolve({}) });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).message, "Không đọc được dữ liệu tải lên.");
  });
});
