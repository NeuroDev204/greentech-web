import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getDeviceCategoryName,
  getDeviceDescription,
  getDeviceDisplayName,
  getDeviceShortDesc,
} from "./deviceCatalog.ts";

const catPanel = { _id: "c1", nameVi: "Pin mặt trời", nameEn: "Solar Panels" };

const makeDevice = (overrides) => ({
  _id: "d1",
  nameVi: "Tấm pin Longi 550W",
  nameEn: "Longi 550W Panel",
  price: 3450000,
  shortDescVi: "Hiệu suất cao",
  shortDescEn: "High efficiency",
  descriptionVi: "",
  descriptionEn: "",
  imgSrc: "/img/panel.png",
  category: catPanel,
  createdAt: "2026-01-01T00:00:00Z",
  ...overrides,
});

describe("deviceCatalog", () => {
  it("falls back to the other language when a name is missing", () => {
    assert.equal(getDeviceDisplayName(makeDevice({ nameEn: "" }), "en"), "Tấm pin Longi 550W");
    assert.equal(getDeviceDisplayName(makeDevice({ nameVi: "" }), "vi"), "Longi 550W Panel");
    assert.equal(getDeviceDisplayName(makeDevice(), "vi"), "Tấm pin Longi 550W");
  });

  it("falls back for the short description too", () => {
    assert.equal(getDeviceShortDesc(makeDevice({ shortDescEn: "" }), "en"), "Hiệu suất cao");
    assert.equal(getDeviceShortDesc(makeDevice(), "en"), "High efficiency");
  });

  it("resolves the modal description with en->vi and shortDesc fallbacks", () => {
    assert.equal(getDeviceDescription(makeDevice({ descriptionVi: "Chi tiết", descriptionEn: "" }), "en"), "Chi tiết");
    assert.equal(getDeviceDescription(makeDevice({ descriptionVi: "", descriptionEn: "" }), "en"), "High efficiency");
    assert.equal(getDeviceDescription(makeDevice({ descriptionVi: "  ", descriptionEn: "Detail" }), "en"), "Detail");
  });

  it("names the category in the active language", () => {
    assert.equal(getDeviceCategoryName(makeDevice(), "vi"), "Pin mặt trời");
    assert.equal(getDeviceCategoryName(makeDevice(), "en"), "Solar Panels");
    assert.equal(getDeviceCategoryName(makeDevice({ category: { _id: "c", nameVi: "Chỉ Việt", nameEn: "" } }), "en"), "Chỉ Việt");
    assert.equal(getDeviceCategoryName(makeDevice({ category: null }), "vi"), "Khác");
    assert.equal(getDeviceCategoryName(makeDevice({ category: null }), "en"), "Other");
  });
});
