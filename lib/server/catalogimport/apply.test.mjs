import { describe, it, after } from "node:test";
import assert from "node:assert/strict";

const { apply } = await import("./apply.ts");
const { newTestDb } = await import("../testdb.ts");

let pool;
const setup = async (t) => (pool = await newTestDb(t));

// Runs apply in its own transaction and commits.
async function applyRows(rows) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const rep = await apply(c, rows, "");
    await c.query("COMMIT");
    return rep;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
const one = async (sql, params) => (await pool.query(sql, params)).rows[0];
const R = (line, brand, name, powerKw, phase, type, costPrice, extra = {}) => ({ line, brand, name, powerKw, phase, type, costPrice, code: "", hasCode: false, ...extra });

describe("catalog import apply", { skip: !process.env.TEST_DATABASE_URL }, () => {
  it("creates brands, the inverter category and devices", async (t) => {
    await setup(t);
    const rep = await applyRows([
      R(2, "Solis", "S6-EH1P5K", 5, "1 pha", "Hybrid", 10000000),
      R(3, "Luxpower", "LXP-10K", 10, "3 pha áp cao", "Hòa lưới", 20000000),
    ]);
    assert.deepEqual([rep.totalRows, rep.created, rep.updated, rep.unchanged, rep.missing, rep.errors.length], [2, 2, 0, 0, 0, 0]);
    assert.equal(rep.createdIds.length, 2);
    const cat = await one("SELECT name_vi, name_en, spec_type, markup_percent FROM device_categories WHERE spec_type = 'inverter'");
    assert.deepEqual([cat.name_vi, cat.name_en, Number(cat.markup_percent)], ["Biến tần", "Inverter", 20]);
    const d = await one("SELECT short_desc_vi, short_desc_en, name_vi, name_en, model_code, en_status FROM devices WHERE source_name = 'LXP-10K'");
    assert.equal(d.short_desc_vi, "Hòa lưới · 3 pha áp cao · 10 kW");
    assert.equal(d.short_desc_en, "On-grid · 3-phase high-voltage · 10 kW");
    assert.equal(d.name_en, "On-grid Inverter Luxpower 10kW LXP-10K");
    assert.equal(d.en_status, "ok");
    assert.equal(d.name_vi, "Biến tần Hòa lưới Luxpower 10kW LXP-10K");
    assert.equal(d.model_code, "LXP-10K");
  });

  it("omits createdIds when nothing was created", async (t) => {
    await setup(t);
    const rows = [R(2, "Solis", "S6-5K", 5, "1 pha", "Hybrid", 1)];
    await applyRows(rows);
    assert.equal("createdIds" in (await applyRows(rows)), false);
  });

  it("reimport is idempotent", async (t) => {
    await setup(t);
    const rows = [R(2, "Solis", "S6-5K", 5.5, "1 pha", "Hybrid", 12000000), R(3, "Deye", "SUN-8K", 8, "3 pha", "Off-grid", 18000000)];
    await applyRows(rows);
    const rep = await applyRows(rows);
    assert.deepEqual([rep.created, rep.updated, rep.unchanged, rep.missing, rep.priceChanges.length], [0, 0, 2, 0, 0]);
  });

  it("update only touches cost, specs and composed names", async (t) => {
    await setup(t);
    const rep1 = await applyRows([
      R(2, "Solis", "S6-5K", 5, "1 pha", "Hybrid", 10000000),
      R(3, "Solis", "S6-6K", 6, "1 pha", "Hybrid", 11000000),
    ]);
    await pool.query("UPDATE devices SET img_src='https://cdn/1.png', description_vi='Chi tiết 1', description_en='Detail 1', name_en='Solis 5K EN', short_desc_vi='Mô tả tay' WHERE id=$1", [rep1.createdIds[0]]);
    await pool.query("UPDATE devices SET img_src='https://cdn/2.png', description_vi='Chi tiết 2', description_en='Detail 2', name_en='Solis 6K EN' WHERE id=$1", [rep1.createdIds[1]]);
    const rep2 = await applyRows([
      R(2, "Solis", "S6-5K", 5.5, "1 pha", "Hybrid", 10500000),
      R(3, "Solis", "S6-6K", 6.5, "3 pha", "Hòa lưới", 11500000),
    ]);
    assert.equal(rep2.updated, 2);
    assert.equal(rep2.priceChanges.length, 2);
    assert.deepEqual(rep2.priceChanges[0], { line: 2, brand: "Solis", name: "S6-5K", oldCostPrice: 10000000, newCostPrice: 10500000, oldSalePrice: 12000000, newSalePrice: 12600000 });
    const d1 = await one("SELECT img_src, description_vi, description_en, name_en, short_desc_vi, short_desc_en, cost_price FROM devices WHERE id=$1", [rep1.createdIds[0]]);
    assert.deepEqual([d1.img_src, d1.description_vi, d1.description_en, d1.name_en], ["https://cdn/1.png", "Chi tiết 1", "Detail 1", "Hybrid Inverter Solis 5.5kW S6-5K"]);
    assert.equal(d1.short_desc_vi, "Mô tả tay");
    assert.equal(d1.short_desc_en, "Hybrid · 1-phase · 5.5 kW");
    assert.equal(Number(d1.cost_price), 10500000);
    const d2 = await one("SELECT short_desc_vi, short_desc_en FROM devices WHERE id=$1", [rep1.createdIds[1]]);
    assert.deepEqual([d2.short_desc_vi, d2.short_desc_en], ["Hòa lưới · 3 pha · 6.5 kW", "On-grid · 3-phase · 6.5 kW"]);
  });

  it("rows missing from the file are left untouched", async (t) => {
    await setup(t);
    await applyRows([R(2, "Solis", "Keep-1", 5, "1 pha", "Hybrid", 10000000), R(3, "Solis", "Missing-2", 6, "1 pha", "Hybrid", 11000000)]);
    const rep = await applyRows([R(2, "Solis", "Keep-1", 5, "1 pha", "Hybrid", 10000000)]);
    assert.deepEqual([rep.missing, rep.unchanged], [1, 1]);
    assert.equal((await one("SELECT deleted_at FROM devices WHERE source_name = 'Missing-2'")).deleted_at, null);
  });

  it("a trashed row is updated but stays trashed", async (t) => {
    await setup(t);
    const rep1 = await applyRows([R(2, "Solis", "Trashed-1", 5, "1 pha", "Hybrid", 10000000)]);
    await pool.query("UPDATE devices SET deleted_at = now() WHERE id = $1", [rep1.createdIds[0]]);
    const rep2 = await applyRows([R(2, "Solis", "Trashed-1", 5, "1 pha", "Hybrid", 12000000)]);
    assert.deepEqual([rep2.inTrash, rep2.updated, rep2.created], [1, 1, 0]);
    const d = await one("SELECT cost_price, deleted_at IS NOT NULL AS trashed FROM devices WHERE id = $1", [rep1.createdIds[0]]);
    assert.equal(Number(d.cost_price), 12000000);
    assert.equal(d.trashed, true);
  });

  it("a device moved to another category is a row error and is not modified", async (t) => {
    await setup(t);
    const cat = (await one("INSERT INTO device_categories (name_vi, name_en) VALUES ('Pin lưu trữ', 'Battery') RETURNING id")).id;
    const brand = (await one("INSERT INTO brands (name) VALUES ('Solis') RETURNING id")).id;
    const dev = (await one("INSERT INTO devices (name_vi, source_name, cost_price, category_id, brand_id) VALUES ('S6-5K', 'S6-5K', 9000000, $1, $2) RETURNING id", [cat, brand])).id;
    const rep = await applyRows([R(2, "Solis", "S6-5K", 5, "1 pha", "Hybrid", 12000000)]);
    assert.equal(rep.errors.length, 1);
    assert.equal(rep.errors[0].line, 2);
    assert.deepEqual([rep.updated, rep.created], [0, 0]);
    const d = await one("SELECT cost_price, category_id FROM devices WHERE id = $1", [dev]);
    assert.deepEqual([Number(d.cost_price), d.category_id], [9000000, cat]);
  });

  it("brands are matched case-insensitively", async (t) => {
    await setup(t);
    await pool.query("INSERT INTO brands (name) VALUES ('Solis')");
    const rep = await applyRows([R(2, "SOLIS", "S6-5K", 5, "1 pha", "Hybrid", 1), R(3, "solis", "S6-6K", 6, "1 pha", "Hybrid", 2)]);
    assert.equal(rep.created, 2);
    assert.equal(Number((await one("SELECT count(*) FROM brands")).count), 1);
  });

  it("model code column and admin edits", async (t) => {
    await setup(t);
    const src = "Biến tần Luxpower 20K 3 pha áp cao";
    const row = R(2, "Luxpower", src, 20, "3 pha", "Hybrid", 54500000);
    const q = () => one("SELECT name_vi, model_code FROM devices WHERE source_name = $1", [src]);
    await applyRows([row]); // no "Mã" column: code derived from the name
    let d = await q();
    assert.deepEqual([d.model_code, d.name_vi], ["20K 3 pha áp cao", "Biến tần Hybrid Luxpower 20kW 20K 3 pha áp cao"]);
    // Admin fixes the code by hand; a re-import without "Mã" keeps it and still matches by the file name.
    await pool.query("UPDATE devices SET model_code = 'LXP-HV-20K' WHERE source_name = $1", [src]);
    const rep = await applyRows([row]);
    d = await q();
    assert.equal(rep.created, 0);
    assert.deepEqual([d.model_code, d.name_vi], ["LXP-HV-20K", "Biến tần Hybrid Luxpower 20kW LXP-HV-20K"]);
    // A "Mã" value in the file wins.
    const withCode = { ...row, code: "TRIP-20K-HV", hasCode: true };
    await applyRows([withCode]);
    d = await q();
    assert.deepEqual([d.model_code, d.name_vi], ["TRIP-20K-HV", "Biến tần Hybrid Luxpower 20kW TRIP-20K-HV"]);
    const again = await applyRows([withCode]);
    assert.deepEqual([again.unchanged, again.updated], [1, 0]);
  });

  it("matches legacy rows by name", async (t) => {
    await setup(t);
    const row = R(2, "Deye", "Solar inverter SUN-3K-G04P1-EU-AM1", 3, "1 pha", "Hòa lưới", 7068600);
    await applyRows([row]);
    await pool.query("UPDATE devices SET source_name = NULL, model_code = '', name_vi = $1", [row.name]);
    const rep = await applyRows([row]);
    const d = await one("SELECT name_vi, coalesce(source_name, '') AS source FROM devices");
    assert.deepEqual([rep.created, rep.updated], [0, 1]);
    assert.deepEqual([d.source, d.name_vi], [row.name, "Biến tần Hòa lưới Deye 3kW SUN-3K-G04P1-EU-AM1"]);
  });

  it("a composed-name clash is a row error", async (t) => {
    await setup(t);
    await applyRows([R(2, "Solis", "S6-5K", 5, "1 pha", "Hybrid", 1)]);
    const rep = await applyRows([R(2, "Solis", "Hybrid Solis S6-5K", 5, "1 pha", "Hybrid", 1)]);
    assert.equal(rep.errors.length, 1);
    assert.equal(rep.errors[0].message, 'Tên ghép "Biến tần Hybrid Solis 5kW S6-5K" trùng với một sản phẩm khác của hãng; hãy thêm cột "Mã" để phân biệt.');
    assert.equal(rep.created, 0);
  });
});
