import { describe, it } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const { seedFoxess, FOXESS_PRODUCTS } = await import("./foxess.ts");
const { listDevices, parseListParams } = await import("../devices/list.ts");
const { newTestDb } = await import("../testdb.ts");

const withClient = async (pool, fn) => {
  const c = await pool.connect();
  try {
    return await fn(c);
  } finally {
    c.release();
  }
};
const list = (o = {}) => listDevices(parseListParams(new URLSearchParams({ pageSize: "50", ...o }), 50));

describe("seedFoxess", { skip: !process.env.TEST_DATABASE_URL }, () => {
  it("loads the 8 products with the right names, specs and sale prices", async (t) => {
    const pool = await newTestDb(t);
    const r = await withClient(pool, seedFoxess);
    assert.equal(r.created.length, 8);
    assert.equal(FOXESS_PRODUCTS.length, 8);
    const page = await list();
    const by = Object.fromEntries(page.items.map((d) => [d.modelCode, d]));
    assert.equal(by["P100E-6-H"].nameVi, "Biến tần Hybrid tích hợp pin FoxESS 6kW P100E-6-H");
    assert.equal(by["P100E-6-H"].nameEn, "All-in-One Hybrid Inverter FoxESS 6kW P100E-6-H");
    assert.deepEqual(by["P100E-6-H"].specs, { powerKw: 6, phase: "1 pha", inverterType: "Hybrid tích hợp pin" });
    assert.equal(by["P100E-6-H"].price, 78_240_000); // 65,200,000 * 1.2
    assert.equal(by["ET10"].nameVi, "Pin lưu trữ FoxESS 10,24kWh ET10");
    assert.deepEqual(by["ET10"].batterySpecs, { capacityKwh: 10.24, voltageV: 204.8, batteryType: "LFP", dodPercent: 95 });
    assert.equal(by["ET10"].price, 54_720_000); // 45,600,000 * 1.2
    assert.equal(by["ET16"].price, 84_240_000); // 70,200,000 * 1.2
    const cats = await pool.query("SELECT name_vi, spec_type, markup_percent::text AS p FROM device_categories ORDER BY spec_type");
    assert.deepEqual(cats.rows, [
      { name_vi: "Pin lưu trữ", spec_type: "battery", p: "20.00" },
      { name_vi: "Biến tần", spec_type: "inverter", p: "20.00" },
    ]);
  });

  it("is insert-only: a re-run skips everything and keeps admin edits", async (t) => {
    const pool = await newTestDb(t);
    await withClient(pool, seedFoxess);
    await pool.query("UPDATE devices SET cost_price = 1 WHERE model_code = 'ET10'");
    const again = await withClient(pool, seedFoxess);
    assert.deepEqual([again.created.length, again.skipped.length], [0, 8]);
    assert.equal((await pool.query("SELECT cost_price::text AS c FROM devices WHERE model_code = 'ET10'")).rows[0].c, "1");
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM devices")).rows[0].n, 8);
  });

  it("reuses an existing 'Fox ESS' brand and a trashed product counts as existing", async (t) => {
    const pool = await newTestDb(t);
    const b = (await pool.query("INSERT INTO brands (name) VALUES ('Fox ESS') RETURNING id")).rows[0].id;
    const inv = (await pool.query("INSERT INTO device_categories (name_vi, spec_type) VALUES ('Biến tần', 'inverter') RETURNING id")).rows[0].id;
    await pool.query("INSERT INTO devices (name_vi, category_id, brand_id, model_code, deleted_at) VALUES ('cũ', $1, $2, 'ET10', now())", [inv, b]);
    const r = await withClient(pool, seedFoxess);
    assert.deepEqual(r.skipped, ["ET10"]);
    assert.equal(r.created.length, 7);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM brands")).rows[0].n, 1);
  });
});
