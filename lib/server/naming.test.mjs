import { test } from "node:test";
import assert from "node:assert/strict";
import { autoShortDesc, compose, composeBattery, batteryShortDesc, typeVi, typeEn } from "./naming.ts";

test("autoShortDesc", () => {
  assert.deepEqual(autoShortDesc("Hybrid", "1 pha", 5), ["Hybrid · 1 pha · 5 kW", "Hybrid · 1-phase · 5 kW"]);
  assert.deepEqual(autoShortDesc("Hybrid tích hợp pin", "1 pha", 6), ["Hybrid tích hợp pin · 1 pha · 6 kW", "All-in-One Hybrid · 1-phase · 6 kW"]);
  assert.deepEqual(autoShortDesc("Hòa lưới", "3 pha áp cao", 12.5), ["Hòa lưới · 3 pha áp cao · 12.5 kW", "On-grid · 3-phase high-voltage · 12.5 kW"]);
});

test("compose", () => {
  const cases = [
    ["Hòa lưới", "Deye", "SUN-3K-G04P1-EU-AM1", 3, "Biến tần Hòa lưới Deye 3kW SUN-3K-G04P1-EU-AM1", "On-grid Inverter Deye 3kW SUN-3K-G04P1-EU-AM1"],
    ["Hoà lưới", "Solis", "S6-GR1P5K-S", 5, "Biến tần Hòa lưới Solis 5kW S6-GR1P5K-S", "On-grid Inverter Solis 5kW S6-GR1P5K-S"],
    ["Hybrid", "Luxpower", "SNA PRO 6.5K", 6.5, "Biến tần Hybrid Luxpower 6,5kW SNA PRO 6.5K", "Hybrid Inverter Luxpower 6.5kW SNA PRO 6.5K"],
    ["Off-grid", "Luxpower", "GETA-LB-EU 3.6K/24V", 3.6, "Biến tần Độc lập Luxpower 3,6kW GETA-LB-EU 3.6K/24V", "Off-grid Inverter Luxpower 3.6kW GETA-LB-EU 3.6K/24V"],
    ["Hybrid", "Solis", "S6-EH3P99.9K10-NV-YD-H", 100, "Biến tần Hybrid Solis 100kW S6-EH3P99.9K10-NV-YD-H", "Hybrid Inverter Solis 100kW S6-EH3P99.9K10-NV-YD-H"],
    ["Lưu trữ", "X", "", 12.25, "Biến tần Lưu trữ X 12,25kW", "Lưu trữ Inverter X 12.25kW"],
  ];
  for (const [typ, brand, code, power, vi, en] of cases) {
    assert.deepEqual(compose(typ, brand, power, code), { vi, en });
  }
});

test("type labels", () => {
  assert.equal(typeVi("độc lập"), "Độc lập");
  assert.equal(typeEn("OFFGRID"), "Off-grid");
  assert.equal(typeEn("ongrid"), "On-grid");
  assert.equal(typeVi("  Khác\u00a0loại "), "Khác loại");
});

test("all-in-one hybrid type and battery names", () => {
  assert.deepEqual(compose("hybrid tích hợp pin", "FoxESS", 6, "P100E-6-H"), {
    vi: "Biến tần Hybrid tích hợp pin FoxESS 6kW P100E-6-H",
    en: "All-in-One Hybrid Inverter FoxESS 6kW P100E-6-H",
  });
  assert.equal(typeEn("all-in-one"), "All-in-One Hybrid");
  assert.equal(typeVi("All-in-One"), "Hybrid tích hợp pin");
  assert.deepEqual(composeBattery(10.24, "FoxESS", "ET10"), {
    vi: "Pin lưu trữ FoxESS 10,24kWh ET10",
    en: "Energy Storage Battery FoxESS 10.24kWh ET10",
  });
  assert.equal(composeBattery(15, "FoxESS", "ET15").vi, "Pin lưu trữ FoxESS 15kWh ET15");
  assert.deepEqual(batteryShortDesc("LFP", 10.24, 204.8), ["LFP · 10,24 kWh · 204,8 V", "LFP · 10.24 kWh · 204.8 V"]);
});
