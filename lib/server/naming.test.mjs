import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveModelCode, compose, typeVi, typeEn } from "./naming.ts";

test("deriveModelCode", () => {
  const cases = [
    ["Deye", "Solar inverter SUN-3K-G04P1-EU-AM1", "SUN-3K-G04P1-EU-AM1"],
    ["Solis", "Hòa lưới Solis S6-GR1P5K-S", "S6-GR1P5K-S"],
    ["Solis", "Hybrid Solis S6-EH1P5K-L-PLUS", "S6-EH1P5K-L-PLUS"],
    ["Solis", "Offgrid Solis S6-EO1P4K-48-P", "S6-EO1P4K-48-P"],
    ["Solis", "Hòa lưới Solis S6-GC80K/S5-GC80K", "S6-GC80K/S5-GC80K"],
    ["Luxpower", "Biến tần Luxpower Hybrid ECO 5K", "ECO 5K"],
    ["Luxpower", "Biến tần Luxpower Hybrid SNA PRO 6.5K", "SNA PRO 6.5K"],
    ["Luxpower", "Offgrid GETA-LB-EU 3.6K/24V", "GETA-LB-EU 3.6K/24V"],
    ["Luxpower", "Biến tần Luxpower 20K 3 pha áp cao", "20K 3 pha áp cao"],
    ["Luxpower", "Combo Eco Beast 6kW/10kWh", "Combo Eco Beast 6kW/10kWh"],
    ["luxpower", "biến tần LUXPOWER hybrid GEN2 6K", "GEN2 6K"],
    ["Solis", "Hoà lưới Solis S5-GR3P10K", "S5-GR3P10K"],
    ["Solis", "Solis", "Solis"],
    ["Deye", "  Solar inverter   SUN-20K-G05  ", "SUN-20K-G05"],
  ];
  for (const [brand, src, want] of cases) assert.equal(deriveModelCode(brand, src), want, src);
  // decomposed (NFD) input is normalized before matching the prefixes
  assert.equal(deriveModelCode("Solis", "Hòa lưới Solis X1".normalize("NFD")), "X1");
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
