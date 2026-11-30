import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { composeInverterName, composeBatteryName, inverterTypeVi } from "./inverterName.ts";

describe("composeInverterName", () => {
  it("matches the server's Vietnamese pattern", () => {
    assert.equal(composeInverterName("Hòa lưới", "Deye", "3", "SUN-3K-G04P1-EU-AM1"), "Biến tần Hòa lưới Deye 3kW SUN-3K-G04P1-EU-AM1");
    assert.equal(composeInverterName("Hoà lưới", "Solis", "5", "S6-GR1P5K-S"), "Biến tần Hòa lưới Solis 5kW S6-GR1P5K-S");
    assert.equal(composeInverterName("Off-grid", "Luxpower", "3.6", "GETA-LB-EU 3.6K/24V"), "Biến tần Độc lập Luxpower 3,6kW GETA-LB-EU 3.6K/24V");
    assert.equal(composeInverterName("Hybrid", "Luxpower", "6,5", " SNA PRO 6.5K "), "Biến tần Hybrid Luxpower 6,5kW SNA PRO 6.5K");
  });

  it("leaves out what is not filled in yet", () => {
    assert.equal(composeInverterName("", "", "", ""), "Biến tần");
    assert.equal(composeInverterName("Hybrid", "Solis", "abc", ""), "Biến tần Hybrid Solis");
    assert.equal(composeInverterName("Lưu trữ", "X", "12.25", ""), "Biến tần Lưu trữ X 12,25kW");
  });
});

describe("battery name preview", () => {
  it("matches the server's Vietnamese pattern", () => {
    assert.equal(composeBatteryName("FoxESS", "10.24", "ET10"), "Pin lưu trữ FoxESS 10,24kWh ET10");
    assert.equal(composeBatteryName("", "x", "ET10"), "Pin lưu trữ ET10");
    assert.equal(inverterTypeVi("All-in-One"), "Hybrid tích hợp pin");
  });
});
