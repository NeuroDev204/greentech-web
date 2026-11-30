import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_QUERY, apiListPath, normalizeDevicePage, parseDeviceQuery, toSearchParams } from "./deviceQuery.ts";

const sp = (s) => new URLSearchParams(s);
const UUID = "123e4567-e89b-12d3-a456-426614174000";
const BRAND_UUID = "223e4567-e89b-12d3-a456-426614174000";

describe("parseDeviceQuery", () => {
  it("uses defaults for an empty query string", () => {
    assert.deepEqual(parseDeviceQuery(sp("")), DEFAULT_QUERY);
  });

  it("falls back to defaults for hand-edited garbage", () => {
    assert.deepEqual(parseDeviceQuery(sp("page=abc&sort=foo&category=x&brand=bad&power=99-100")), DEFAULT_QUERY);
    assert.equal(parseDeviceQuery(sp("page=0")).page, 1);
    assert.equal(parseDeviceQuery(sp("page=-3")).page, 1);
    assert.equal(parseDeviceQuery(sp("page=2.5")).page, 1);
    assert.equal(parseDeviceQuery(sp("page=500000000000000000")).page, 1);
    assert.equal(parseDeviceQuery(sp("page=1000001")).page, 1);
    assert.equal(parseDeviceQuery(sp("page=1000000")).page, 1000000);
  });

  it("keeps valid values and trims/limits text and inverter filters", () => {
    const q = parseDeviceQuery(
      sp(
        "q=%20m%C3%A1y%20b%C6%A1m%20&sort=price_desc&page=3&category=" +
          UUID.toUpperCase() +
          "&brand=" +
          BRAND_UUID.toUpperCase() +
          "&type=%20Hybrid%20&phase=%203%20pha%20&power=10-20",
      ),
    );
    assert.deepEqual(q, {
      q: "máy bơm",
      category: UUID,
      brand: BRAND_UUID,
      type: "Hybrid",
      phase: "3 pha",
      power: "10-20",
      capacity: "",
      sort: "price_desc",
      page: 3,
    });
    assert.equal(parseDeviceQuery(sp("q=" + "a".repeat(150))).q.length, 100);
    assert.equal(parseDeviceQuery(sp("type=" + "t".repeat(150))).type.length, 100);
    assert.equal(parseDeviceQuery(sp("phase=" + "p".repeat(150))).phase.length, 100);
  });

  it("accepts power_asc/power_desc sorts and all valid power ranges", () => {
    assert.equal(parseDeviceQuery(sp("sort=power_asc")).sort, "power_asc");
    assert.equal(parseDeviceQuery(sp("sort=power_desc")).sort, "power_desc");
    for (const r of ["0-5", "5-10", "10-20", "20-50", "50-"]) {
      assert.equal(parseDeviceQuery(sp("power=" + r)).power, r);
    }
  });
});

describe("toSearchParams", () => {
  it("omits defaults and round-trips", () => {
    assert.equal(toSearchParams(DEFAULT_QUERY), "");
    const q = {
      q: "đèn 50%",
      category: UUID,
      brand: BRAND_UUID,
      type: "Hòa lưới",
      phase: "3 pha áp cao",
      power: "20-50",
      capacity: "10-15",
      sort: "capacity_desc",
      page: 2,
    };
    assert.deepEqual(parseDeviceQuery(new URLSearchParams(toSearchParams(q))), q);
    assert.equal(toSearchParams({ ...DEFAULT_QUERY, page: 1, sort: "price_asc" }), "sort=price_asc");
  });
});

describe("apiListPath", () => {
  it("encodes Vietnamese text and always sends paging and language", () => {
    const path = apiListPath(
      {
        q: "máy bơm",
        category: UUID,
        brand: BRAND_UUID,
        type: "Hybrid",
        phase: "1 pha",
        power: "5-10",
        sort: "power_asc",
        page: 2,
      },
      12,
      "en",
    );
    const url = new URL("http://x" + path);
    assert.equal(url.pathname, "/devices");
    assert.equal(url.searchParams.get("q"), "máy bơm");
    assert.equal(url.searchParams.get("category"), UUID);
    assert.equal(url.searchParams.get("brand"), BRAND_UUID);
    assert.equal(url.searchParams.get("type"), "Hybrid");
    assert.equal(url.searchParams.get("phase"), "1 pha");
    assert.equal(url.searchParams.get("powerMin"), "5");
    assert.equal(url.searchParams.get("powerMax"), "10");
    assert.equal(url.searchParams.get("sort"), "power_asc");
    assert.equal(url.searchParams.get("page"), "2");
    assert.equal(url.searchParams.get("pageSize"), "12");
    assert.equal(url.searchParams.get("lang"), "en");
  });

  it("maps every capacity range to capacityMin and capacityMax", () => {
    const check = (capacity, min, max) => {
      const url = new URL("http://x" + apiListPath({ ...DEFAULT_QUERY, capacity }, 12, "vi"));
      assert.equal(url.searchParams.get("capacityMin"), min);
      assert.equal(url.searchParams.get("capacityMax"), max);
      assert.equal(url.searchParams.has("capacity"), false);
    };
    check("", null, null);
    check("0-10", null, "10");
    check("10-15", "10", "15");
    check("15-", "15", null);
    assert.equal(parseDeviceQuery(sp("capacity=9-99")).capacity, "");
    assert.equal(parseDeviceQuery(sp("sort=capacity_asc")).sort, "capacity_asc");
  });

  it("maps every power range to powerMin and powerMax", () => {
    const check = (power, min, max) => {
      const url = new URL("http://x" + apiListPath({ ...DEFAULT_QUERY, power }, 12, "vi"));
      assert.equal(url.searchParams.get("powerMin"), min);
      assert.equal(url.searchParams.get("powerMax"), max);
      assert.equal(url.searchParams.has("power"), false);
    };
    check("", null, null);
    check("0-5", null, "5");
    check("5-10", "5", "10");
    check("10-20", "10", "20");
    check("20-50", "20", "50");
    check("50-", "50", null);
  });

  it("adds admin=1 only for the signed-in admin", () => {
    assert.equal(new URL("http://x" + apiListPath(DEFAULT_QUERY, 20, "vi", true)).searchParams.get("admin"), "1");
    assert.equal(new URL("http://x" + apiListPath(DEFAULT_QUERY, 20, "vi", false)).searchParams.has("admin"), false);
    assert.equal(new URL("http://x" + apiListPath(DEFAULT_QUERY, 20, "vi")).searchParams.has("admin"), false);
  });

  it("leaves out empty filters", () => {
    const url = new URL("http://x" + apiListPath(DEFAULT_QUERY, 20, "vi"));
    assert.equal(url.searchParams.has("q"), false);
    assert.equal(url.searchParams.has("category"), false);
    assert.equal(url.searchParams.has("brand"), false);
    assert.equal(url.searchParams.has("type"), false);
    assert.equal(url.searchParams.has("phase"), false);
    assert.equal(url.searchParams.has("powerMin"), false);
    assert.equal(url.searchParams.has("powerMax"), false);
  });
});

describe("normalizeDevicePage", () => {
  const cat = { _id: "c1", nameVi: "Pin", nameEn: "Panels" };
  const dev = (id, name, price, createdAt) => ({ _id: id, nameVi: name, nameEn: "", price, category: cat, createdAt, shortDescVi: "", shortDescEn: "", descriptionVi: "", descriptionEn: "", imgSrc: "" });

  it("passes a current-API page through untouched", () => {
    const page = { items: [dev("a", "A", 1, "2026-01-01")], page: 2, pageSize: 12, total: 13, totalPages: 2, facets: { categories: [] } };
    assert.equal(normalizeDevicePage(page, DEFAULT_QUERY, 12), page);
  });

  it("pages a legacy array response on the client", () => {
    const legacy = [dev("a", "Alpha", 3, "2026-01-03"), dev("b", "Beta", 2, "2026-01-02"), dev("c", "Gamma", 1, "2026-01-01")];
    const p = normalizeDevicePage(legacy, { ...DEFAULT_QUERY, page: 2 }, 2);
    assert.equal(p.items.length, 1);
    assert.equal(p.items[0]._id, "c");
    assert.equal(p.total, 3);
    assert.equal(p.totalPages, 2);
    assert.equal(p.facets.categories[0].count, 3);
  });

  it("legacy fallback filters and sorts by battery capacity", () => {
    const bat = (id, kwh) => ({ ...dev(id, id, 100, "2026-01-01"), batterySpecs: { capacityKwh: kwh, voltageV: 204.8, batteryType: "LFP", dodPercent: null } });
    const legacy = [dev("inv", "inv", 100, "2026-01-01"), bat("et16", 15.36), bat("et10", 10.24)];
    const q = { q: "", category: "", sort: "capacity_asc", page: 1 };
    assert.deepEqual(normalizeDevicePage(legacy, q, 12).items.map((d) => d._id), ["et10", "et16", "inv"]);
    assert.deepEqual(normalizeDevicePage(legacy, { ...q, capacity: "15-" }, 12).items.map((d) => d._id), ["et16"]);
  });

  it("filters, sorts and counts a legacy array like the server would", () => {
    const legacy = [dev("a", "Đèn", 0, "2026-01-03"), dev("b", "Máy bơm", 200, "2026-01-02"), dev("c", "Máy cắt", 100, "2026-01-01")];
    const p = normalizeDevicePage(legacy, { q: "may", category: "", sort: "price_asc", page: 1 }, 12);
    assert.deepEqual(p.items.map((d) => d._id), ["c", "b"]);
    assert.equal(p.total, 2);
    const none = normalizeDevicePage(legacy, { q: "", category: "other", sort: "newest", page: 1 }, 12);
    assert.equal(none.total, 0);
    assert.deepEqual(none.items, []);
    assert.equal(none.facets.categories[0].count, 3);
  });
});
