import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  OTHER_CATEGORY_ID,
  filterAndSortDevices,
  getCategoryOptions,
  getDeviceCategoryId,
  getDeviceCategoryName,
  getDeviceDescription,
} from "./deviceCatalog.ts";

const catPanel = { _id: "c1", nameVi: "Pin mặt trời", nameEn: "Solar Panels" };
const catInverter = { _id: "c2", nameVi: "Biến tần", nameEn: "Inverters" };
const catEmpty = { _id: "c3", nameVi: "Trống", nameEn: "Empty" };

const categories = [catPanel, catInverter, catEmpty];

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

const sampleDevices = [
  makeDevice({ _id: "d1", nameVi: "Tấm pin Longi 550W", nameEn: "Longi 550W", price: 3450000, category: catPanel }),
  makeDevice({
    _id: "d2",
    nameVi: "Biến tần Huawei 5kW",
    nameEn: "",
    shortDescVi: "Hòa lưới 1 pha",
    shortDescEn: "",
    price: 18500000,
    category: catInverter,
  }),
  makeDevice({
    _id: "d3",
    nameVi: "Áp tô mát DC",
    nameEn: "DC Breaker",
    shortDescVi: "Bảo vệ quá dòng",
    shortDescEn: "Overcurrent protection",
    price: 0,
    category: null,
  }),
  makeDevice({
    _id: "d4",
    nameVi: "Phụ kiện cũ",
    nameEn: "Legacy Accessory",
    shortDescVi: "Danh mục đã xoá",
    shortDescEn: "Deleted category",
    price: 500000,
    category: { _id: "deleted-cat", nameVi: "Đã xoá", nameEn: "Deleted" },
  }),
];

describe("deviceCatalog", () => {
  it("resolves category IDs and localized names including uncategorized/orphaned items", () => {
    assert.equal(getDeviceCategoryId(sampleDevices[0], categories), "c1");
    assert.equal(getDeviceCategoryId(sampleDevices[2], categories), OTHER_CATEGORY_ID);
    assert.equal(getDeviceCategoryId(sampleDevices[3], categories), OTHER_CATEGORY_ID);

    assert.equal(getDeviceCategoryName(sampleDevices[0], categories, "vi"), "Pin mặt trời");
    assert.equal(getDeviceCategoryName(sampleDevices[0], categories, "en"), "Solar Panels");
    assert.equal(getDeviceCategoryName(sampleDevices[2], categories, "vi"), "Khác");
    assert.equal(getDeviceCategoryName(sampleDevices[2], categories, "en"), "Other");
  });

  it("returns only non-empty categories plus Other when uncategorized items exist", () => {
    const optsVi = getCategoryOptions(sampleDevices, categories, "vi");
    assert.deepEqual(optsVi, [
      { id: "c1", name: "Pin mặt trời", count: 1 },
      { id: "c2", name: "Biến tần", count: 1 },
      { id: OTHER_CATEGORY_ID, name: "Khác", count: 2 },
    ]);

    const optsEn = getCategoryOptions(sampleDevices, categories, "en");
    assert.equal(optsEn[2].name, "Other");
  });

  it("sorts positive prices ascending with zero-price devices at the end", () => {
    const result = filterAndSortDevices(sampleDevices, categories, {
      query: "",
      categoryId: "all",
      sort: "price-asc",
      lang: "vi",
    });
    assert.deepEqual(
      result.map((d) => d._id),
      ["d4", "d1", "d2", "d3"]
    );
  });

  it("sorts positive prices descending with zero-price devices at the end", () => {
    const result = filterAndSortDevices(sampleDevices, categories, {
      query: "",
      categoryId: "all",
      sort: "price-desc",
      lang: "vi",
    });
    assert.deepEqual(
      result.map((d) => d._id),
      ["d2", "d1", "d4", "d3"]
    );
  });

  it("sorts names alphabetically with Vietnamese locale without mutating input", () => {
    const originalIds = sampleDevices.map((d) => d._id);
    const result = filterAndSortDevices(sampleDevices, categories, {
      query: "",
      categoryId: "all",
      sort: "name-asc",
      lang: "vi",
    });
    assert.deepEqual(
      result.map((d) => d._id),
      ["d3", "d2", "d4", "d1"]
    );
    assert.deepEqual(
      sampleDevices.map((d) => d._id),
      originalIds
    );
  });

  it("filters by categoryId including OTHER_CATEGORY_ID", () => {
    const others = filterAndSortDevices(sampleDevices, categories, {
      query: "",
      categoryId: OTHER_CATEGORY_ID,
      sort: "default",
      lang: "vi",
    });
    assert.deepEqual(
      others.map((d) => d._id),
      ["d3", "d4"]
    );
  });

  it("searches case-insensitively with trim across name, shortDesc, and category with en->vi fallback", () => {
    const byFallbackEn = filterAndSortDevices(sampleDevices, categories, {
      query: "  huawei  ",
      categoryId: "all",
      sort: "default",
      lang: "en",
    });
    assert.deepEqual(
      byFallbackEn.map((d) => d._id),
      ["d2"]
    );

    const byCategory = filterAndSortDevices(sampleDevices, categories, {
      query: "solar panels",
      categoryId: "all",
      sort: "default",
      lang: "en",
    });
    assert.deepEqual(
      byCategory.map((d) => d._id),
      ["d1"]
    );

    const byShortDesc = filterAndSortDevices(sampleDevices, categories, {
      query: "quá dòng",
      categoryId: "all",
      sort: "default",
      lang: "vi",
    });
    assert.deepEqual(
      byShortDesc.map((d) => d._id),
      ["d3"]
    );
  });

  it("resolves modal description with en->vi and shortDesc fallbacks", () => {
    const withViDescOnly = makeDevice({
      descriptionVi: "Mô tả chi tiết tiếng Việt",
      descriptionEn: "",
      shortDescVi: "Mô tả ngắn",
      shortDescEn: "Short EN",
    });
    assert.equal(getDeviceDescription(withViDescOnly, "en"), "Mô tả chi tiết tiếng Việt");
    assert.equal(getDeviceDescription(sampleDevices[1], "en"), "Hòa lưới 1 pha");
  });
});
