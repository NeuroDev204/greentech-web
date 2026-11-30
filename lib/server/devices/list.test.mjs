import { describe, it, after } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const { parseListParams, listDevices } = await import("./list.ts");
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

const P = (o = {}) => parseListParams(new URLSearchParams(o), 12);
const list = (o = {}) => listDevices(P(o));
const names = (p) => p.items.map((d) => d.nameVi);

describe("parseListParams", () => {
  it("defaults and trimming", () => {
    const d = P();
    assert.deepEqual([d.sort, d.page, d.pageSize, d.lang, d.q, d.categoryId], ["newest", 1, 12, "vi", "", ""]);
    const p = P({ q: "  máy bơm  ", category: "123E4567-E89B-12D3-A456-426614174000" });
    assert.equal(p.q, "máy bơm");
    assert.equal(p.categoryId, "123e4567-e89b-12d3-a456-426614174000");
  });

  it("rejects bad values with INVALID_QUERY", () => {
    const cases = [
      ["page", { page: "0" }], ["page", { page: "abc" }], ["page", { page: "500000000000000000" }], ["page", { page: "1000001" }],
      ["pageSize", { pageSize: "101" }], ["sort", { sort: "foo" }], ["sort", { sort: "toString" }], ["category", { category: "nope" }],
      ["brand", { brand: "not-a-uuid" }], ["lang", { lang: "fr" }], ["q", { q: "a".repeat(101) }],
      ["type", { type: "x".repeat(101) }], ["phase", { phase: "p".repeat(101) }],
      ["powerMin", { powerMin: "-1" }], ["powerMin", { powerMin: "abc" }], ["powerMin", { powerMin: "NaN" }],
      ["powerMax", { powerMax: "-0.5" }], ["powerMax", { powerMax: "Inf" }], ["powerMin", { powerMin: "10", powerMax: "5" }],
    ];
    for (const [field, q] of cases) {
      assert.throws(() => P(q), (e) => e.code === "INVALID_QUERY" && e.status === 400 && !!e.fields[field], JSON.stringify(q));
    }
  });

  it("rejects a reversed or non-numeric capacity range", () => {
    assert.throws(() => P({ capacityMin: "5", capacityMax: "1" }), (e) => e.code === "INVALID_QUERY" && "capacityMin" in e.fields);
    assert.throws(() => P({ capacityMax: "abc" }), (e) => e.code === "INVALID_QUERY" && "capacityMax" in e.fields);
  });

  it("reports every field error at once", () => {
    assert.throws(() => P({ page: "0", sort: "x", lang: "fr", category: "z" }),
      (e) => e.code === "INVALID_QUERY" && Object.keys(e.fields).sort().join() === "category,lang,page,sort");
  });

  it("accepts the highest page and empty values", () => {
    assert.equal(P({ page: "1000000" }).page, 1000000);
    const p = P({ page: "", sort: "", category: "", powerMin: "1e1", powerMax: "10.5" });
    assert.deepEqual([p.page, p.sort, p.powerMin, p.powerMax], [1, "newest", 10, 10.5]);
  });
});

describe("listDevices", { skip: !process.env.TEST_DATABASE_URL }, () => {
  after(() => getPool().end());

  it("pagination and totals", async (t) => {
    pool = await newTestDb(t);
    const c = await cat("A");
    for (let i = 0; i < 25; i++) await seed(c, "dev " + i);
    const p = await list({ pageSize: "10", page: "3" });
    assert.deepEqual([p.items.length, p.total, p.totalPages, p.page, p.pageSize], [5, 25, 3, 3, 10]);
    const past = await list({ pageSize: "10", page: "4" });
    assert.deepEqual([past.items.length, past.total], [0, 25]);
    const d = await list();
    assert.deepEqual([d.pageSize, d.items.length, d.totalPages], [12, 12, 3]);
  });

  it("price sorts put unpriced devices last", async (t) => {
    pool = await newTestDb(t);
    const c = await cat("A");
    await seed(c, "free", "", -1); await seed(c, "mid", "", 300000); await seed(c, "low", "", 100000);
    assert.equal(names(await list({ sort: "price_asc" })).join(), "low,mid,free");
    assert.equal(names(await list({ sort: "price_desc" })).join(), "mid,low,free");
  });

  it("price sorts and shown prices use the rounded sale price", async (t) => {
    pool = await newTestDb(t);
    const c = await cat("A", { percent: 20 });
    await seed(c, "a", "", 8625001); await seed(c, "b", "", 8625000); await seed(c, "c", "", 10000000);
    const asc = await list({ sort: "price_asc" });
    assert.equal(names(asc).join(), "b,a,c");
    assert.deepEqual(asc.items.map((d) => d.price), [10350000, 10360000, 12000000]);
    assert.equal(names(await list({ sort: "price_desc" })).join(), "c,a,b");
  });

  it("name sort by language", async (t) => {
    pool = await newTestDb(t);
    const c = await cat("A");
    await seed(c, "Đèn", "Alpha lamp"); await seed(c, "Ắc quy", "Zed battery"); await seed(c, "Biến tần", "");
    assert.equal(names(await list({ sort: "name_asc", lang: "vi" })).join(), "Ắc quy,Biến tần,Đèn");
    assert.equal(names(await list({ sort: "name_asc", lang: "en" })).join(), "Đèn,Biến tần,Ắc quy");
  });

  it("search escapes LIKE and ignores accents", async (t) => {
    pool = await newTestDb(t);
    const lamp = await cat("Đèn"), inv = await cat("Biến tần");
    await seed(lamp, "Đèn 50% sáng"); await seed(lamp, "Đèn 500W"); await seed(lamp, "Máy bơm"); await seed(inv, "Zzz");
    for (const [q, want] of [["den 50%", "Đèn 50% sáng"], ["may bom", "Máy bơm"], ["ĐÈN 500", "Đèn 500W"], ["bien", "Zzz"]]) {
      assert.deepEqual(names(await list({ q })), [want], q);
    }
    for (const q of ["_", "\\", "%%"]) assert.equal((await list({ q })).items.length, 0, q);
  });

  it("facets ignore the category filter but follow q", async (t) => {
    pool = await newTestDb(t);
    const a = await cat("A"), b = await cat("B");
    await seed(a, "x1"); await seed(a, "x2"); await seed(b, "y1");
    let p = await list({ category: a });
    assert.deepEqual([p.items.length, p.total, p.facets.categories.map((f) => f.count)], [2, 2, [2, 1]]);
    assert.equal(p.facets.categories[0]._id, a);
    p = await list({ q: "y1" });
    assert.deepEqual([p.facets.categories.map((f) => f._id), p.total], [[b], 1]);
    p = await list({ category: b, q: "x1" });
    assert.deepEqual([p.total, p.items.length, p.facets.categories.map((f) => f._id)], [0, 0, [a]]);
  });

  it("excludes trashed devices and categories", async (t) => {
    pool = await newTestDb(t);
    const live = await cat("Live"), gone = await cat("Gone");
    await seed(live, "visible");
    const t1 = await seed(live, "trashed device"), t2 = await seed(gone, "in trashed category");
    await pool.query("UPDATE devices SET deleted_at = now() WHERE id = ANY($1)", [[t1, t2]]);
    await pool.query("UPDATE device_categories SET deleted_at = now() WHERE id = $1", [gone]);
    const p = await list();
    assert.deepEqual([names(p), p.total, p.facets.categories.length], [["visible"], 1, 1]);
  });

  it("filters by brand, type, phase and power", async (t) => {
    pool = await newTestDb(t);
    const inv = await cat("Biến tần", { specType: "inverter", percent: 10 }), other = await cat("Đèn");
    const solis = await brand("Solis"), deye = await brand("Deye");
    await seedInv(inv, solis, "Solis 5K", 1000, 5, "1 pha", "Hybrid");
    await seedInv(inv, solis, "Solis 10K", 2000, 10, "3 pha", "Bám tải");
    await seedInv(inv, deye, "Deye 8K", 1500, 8, "1 pha", "Hybrid");
    await seedInv(inv, deye, "Deye 15K", 3000, 15, "3 pha", "Độc lập");
    await seed(other, "Đèn LED", "", 500);
    const n = async (o) => names(await list({ ...o, sort: "name_asc" })).join();
    assert.equal(await n({ brand: solis }), "Solis 10K,Solis 5K");
    assert.equal(await n({ type: "  Hybrid  " }), "Deye 8K,Solis 5K");
    assert.equal(await n({ type: "hybrid" }), "");
    assert.equal(await n({ phase: "3 pha" }), "Deye 15K,Solis 10K");
    assert.equal(await n({ powerMin: "5", powerMax: "10" }), "Deye 8K,Solis 10K,Solis 5K");
    assert.equal(await n({ powerMin: "10" }), "Deye 15K,Solis 10K");
    assert.equal(await n({ powerMax: "0" }), "");
    assert.equal(await n({ brand: deye, type: "Hybrid", phase: "1 pha", powerMin: "6", powerMax: "9" }), "Deye 8K");
  });

  it("facets for brands, types and phases", async (t) => {
    pool = await newTestDb(t);
    const inv = await cat("Biến tần", { specType: "inverter" }), other = await cat("Phụ kiện");
    const solis = await brand("Solis"), deye = await brand("Deye");
    await seedInv(inv, solis, "Solis 5K", 1000, 5, "1 pha", "Hybrid");
    await seedInv(inv, solis, "Solis 10K", 2000, 10, "3 pha", "Hybrid");
    await seedInv(inv, deye, "Deye 8K", 1500, 8, "1 pha", "Bám tải");
    const trashed = await seedInv(inv, deye, "Deye Trashed", 1500, 8, "3 pha", "Độc lập");
    await pool.query("UPDATE devices SET deleted_at = now() WHERE id = $1", [trashed]);
    await seed(other, "Cáp DC", "", 100);
    const p = await list({ brand: deye, type: "Bám tải", phase: "1 pha", powerMin: "7" });
    assert.equal(p.total, 1);
    assert.deepEqual(p.facets.brands, [{ _id: deye, name: "Deye", count: 1 }, { _id: solis, name: "Solis", count: 2 }]);
    assert.deepEqual(p.facets.types, [{ value: "Bám tải", count: 1 }, { value: "Hybrid", count: 2 }]);
    assert.deepEqual(p.facets.phases, [{ value: "1 pha", count: 2 }, { value: "3 pha", count: 1 }]);
    const q = await list({ q: "Solis" });
    assert.deepEqual([q.total, q.facets.brands.length, q.facets.types, q.facets.phases.length], [2, 1, [{ value: "Hybrid", count: 2 }], 2]);
    const none = await list({ q: "khongtontai" });
    assert.deepEqual(none.facets, { categories: [], brands: [], types: [], phases: [], batteryTypes: [] });
  });

  it("battery capacity filter, sort and type facet", async (t) => {
    pool = await newTestDb(t);
    const bat = await cat("Pin lưu trữ", { specType: "battery" }), inv = await cat("Biến tần", { specType: "inverter" });
    const fox = await brand("FoxESS");
    const seedBat = async (name, kwh) => {
      const id = await seed(bat, name, "", 1000, fox);
      await pool.query("INSERT INTO battery_specs (device_id, capacity_kwh, voltage_v, battery_type) VALUES ($1,$2,204.8,'LFP')", [id, kwh]);
    };
    await seedBat("ET16", 15.36); await seedBat("ET10", 10.24);
    await seed(inv, "Inv", "", 1000, fox);
    assert.equal(names(await list({ capacityMin: "12" })).join(), "ET16");
    assert.equal(names(await list({ capacityMax: "12" })).join(), "ET10");
    assert.equal(names(await list({ sort: "capacity_asc" })).join(), "ET10,ET16,Inv");
    assert.equal(names(await list({ sort: "capacity_desc" })).join(), "ET16,ET10,Inv");
    assert.deepEqual((await list()).facets.batteryTypes, [{ value: "LFP", count: 2 }]);
    assert.deepEqual((await list({ capacityMin: "10" })).items.map((d) => d.batterySpecs.capacityKwh).sort(), [10.24, 15.36]);
  });

  it("power sort puts devices without specs last", async (t) => {
    pool = await newTestDb(t);
    const inv = await cat("Biến tần", { specType: "inverter" }), other = await cat("Phụ kiện");
    const solis = await brand("Solis");
    await seed(other, "NoSpecs", "", 100);
    await seedInv(inv, solis, "Mid 10K", 100, 10, "3 pha", "Hybrid");
    await seedInv(inv, solis, "Small 3.5K", 100, 3.5, "1 pha", "Hybrid");
    await seedInv(inv, solis, "Big 50K", 100, 50, "3 pha", "Bám tải");
    assert.equal(names(await list({ sort: "power_asc" })).join(), "Small 3.5K,Mid 10K,Big 50K,NoSpecs");
    assert.equal(names(await list({ sort: "power_desc" })).join(), "Big 50K,Mid 10K,Small 3.5K,NoSpecs");
  });

  it("search matches the brand name", async (t) => {
    pool = await newTestDb(t);
    const inv = await cat("Biến tần", { specType: "inverter" });
    const lux = await brand("Luxpower"), vn = await brand("Đức Solar");
    await seedInv(inv, lux, "ECO 5K", 100, 5, "1 pha", "Hybrid");
    await seedInv(inv, vn, "Alpha 10K", 200, 10, "3 pha", "Bám tải");
    const p = await list({ q: "luxpower" });
    assert.deepEqual([names(p), p.facets.brands.map((b) => b._id)], [["ECO 5K"], [lux]]);
    assert.deepEqual(names(await list({ q: "duc solar" })), ["Alpha 10K"]);
  });
});
