import { describe, it } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const { parseDeviceForm, insertDevice, replaceDevice, refreshAutoShortDesc } = await import("./write.ts");
const { newTestDb } = await import("../testdb.ts");

let pool;
const cat = async (name, specType = null) =>
  (await pool.query("INSERT INTO device_categories (name_vi, name_en, spec_type) VALUES ($1,$1,$2) RETURNING id", [name, specType])).rows[0].id;
const brand = async (name) => (await pool.query("INSERT INTO brands (name) VALUES ($1) RETURNING id", [name])).rows[0].id;
const form = (o) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.append(k, v);
  return f;
};
const EN = ["", "", ""];
// parse + insert; returns the stored device
const create = async (o) => {
  const { d, categoryId, brandId } = await parseDeviceForm(form({ costPrice: "1000000", ...o }), false);
  return insertDevice(d, d.shortDescEn ? ["x", d.shortDescEn, ""] : EN, "ok", "", categoryId, brandId, null);
};
const fields = async (o) => parseDeviceForm(form(o), false).then(() => null, (e) => e.fields);

describe("device write: battery specs and auto short descriptions", { skip: !process.env.TEST_DATABASE_URL }, () => {
  it("battery category: composed name, specs round-trip, auto short description", async (t) => {
    pool = await newTestDb(t);
    const bat = await cat("Pin lưu trữ", "battery");
    const b = await brand("FoxESS");
    const dev = await create({ category: bat, brand: b, modelCode: "ET10", capacityKwh: "10,24", voltageV: "204.8", batteryType: "LFP", dodPercent: "95" });
    assert.equal(dev.nameVi, "Pin lưu trữ FoxESS 10,24kWh ET10");
    assert.deepEqual(dev.batterySpecs, { capacityKwh: 10.24, voltageV: 204.8, batteryType: "LFP", dodPercent: 95 });
    assert.equal(dev.specs, null);
    assert.equal(dev.shortDescVi, "LFP · 10,24 kWh · 204,8 V");
    assert.equal(dev.shortDescEn, "LFP · 10.24 kWh · 204.8 V");
    const noDod = await create({ category: bat, brand: b, modelCode: "ET16", capacityKwh: "15.36", voltageV: "204.8", batteryType: "LFP", dodPercent: "" });
    assert.equal(noDod.batterySpecs.dodPercent, null);
  });

  it("battery validation lists every problem", async (t) => {
    pool = await newTestDb(t);
    const bat = await cat("Pin lưu trữ", "battery");
    const b = await brand("FoxESS");
    const f = await fields({ category: bat, brand: b, modelCode: "", capacityKwh: "", voltageV: "-1", batteryType: "", dodPercent: "101" });
    assert.deepEqual(Object.keys(f).sort(), ["batteryType", "capacityKwh", "dodPercent", "modelCode", "voltageV"]);
  });

  it("inverter category with empty short description gets the auto one; typed text is kept", async (t) => {
    pool = await newTestDb(t);
    const inv = await cat("Biến tần", "inverter");
    const b = await brand("FoxESS");
    const base = { category: inv, brand: b, modelCode: "P100E-6-H", powerKw: "6", phase: "1 pha", inverterType: "Hybrid tích hợp pin" };
    const auto = await create(base);
    assert.equal(auto.shortDescVi, "Hybrid tích hợp pin · 1 pha · 6 kW");
    assert.equal(auto.nameVi, "Biến tần Hybrid tích hợp pin FoxESS 6kW P100E-6-H");
    const typed = await create({ ...base, modelCode: "P100E-8-H", powerKw: "8", shortDescVi: "Mô tả tay" });
    assert.equal(typed.shortDescVi, "Mô tả tay");
    // replace keeps typed text too
    const p = await parseDeviceForm(form({ costPrice: "1", ...base, modelCode: "P100E-8-H", powerKw: "8", shortDescVi: "Mô tả tay 2" }), false);
    const res = await replaceDevice(typed._id, p.d, EN, "ok", "", p.categoryId, p.brandId);
    assert.equal(res.device.shortDescVi, "Mô tả tay 2");
  });

  it("an auto short description follows the specs on edit; a typed one does not", async (t) => {
    pool = await newTestDb(t);
    const inv = await cat("Biến tần", "inverter");
    const b = await brand("FoxESS");
    const base = { category: inv, brand: b, modelCode: "P100E-6-H", phase: "1 pha", inverterType: "Hybrid" };
    const dev = await create({ ...base, powerKw: "6" });
    assert.equal(dev.shortDescVi, "Hybrid · 1 pha · 6 kW");
    // the form re-submits the stored text; the power changes to 8
    const p = await parseDeviceForm(form({ costPrice: "1", ...base, powerKw: "8", shortDescVi: dev.shortDescVi }), false);
    refreshAutoShortDesc(p.d, dev);
    assert.equal(p.d.shortDescVi, "Hybrid · 1 pha · 8 kW");
    assert.equal(p.d.shortDescEn, "Hybrid · 1-phase · 8 kW");
    // a description the admin typed is left alone
    const typed = await parseDeviceForm(form({ costPrice: "1", ...base, powerKw: "8", shortDescVi: "Mô tả tay" }), false);
    refreshAutoShortDesc(typed.d, dev);
    assert.equal(typed.d.shortDescVi, "Mô tả tay");
    assert.equal(typed.d.shortDescEn, "");
    // batteries too
    const bat = await cat("Pin lưu trữ", "battery");
    const pin = await create({ category: bat, brand: b, modelCode: "ET10", capacityKwh: "10.24", voltageV: "204.8", batteryType: "LFP" });
    const q = await parseDeviceForm(form({ costPrice: "1", category: bat, brand: b, modelCode: "ET10", capacityKwh: "12", voltageV: "204.8", batteryType: "LFP", shortDescVi: pin.shortDescVi }), false);
    refreshAutoShortDesc(q.d, pin);
    assert.equal(q.d.shortDescVi, "LFP · 12 kWh · 204,8 V");
  });

  it("moving a battery out of its category drops the specs, and back re-creates them", async (t) => {
    pool = await newTestDb(t);
    const bat = await cat("Pin lưu trữ", "battery");
    const plain = await cat("Phụ kiện");
    const b = await brand("FoxESS");
    const dev = await create({ category: bat, brand: b, modelCode: "ET10", capacityKwh: "10.24", voltageV: "204.8", batteryType: "LFP" });
    const out = await parseDeviceForm(form({ costPrice: "1", category: plain, brand: b, nameVi: "Cáp" }), false);
    const r1 = await replaceDevice(dev._id, out.d, EN, "ok", "", out.categoryId, out.brandId);
    assert.equal(r1.device.batterySpecs, null);
    const back = await parseDeviceForm(form({ costPrice: "1", category: bat, brand: b, modelCode: "ET10", capacityKwh: "10.24", voltageV: "204.8", batteryType: "LFP" }), false);
    const r2 = await replaceDevice(dev._id, back.d, EN, "ok", "", back.categoryId, back.brandId);
    assert.equal(r2.device.batterySpecs.capacityKwh, 10.24);
  });
});
