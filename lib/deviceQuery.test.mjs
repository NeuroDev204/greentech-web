import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_QUERY, apiListPath, normalizeDevicePage, parseDeviceQuery, toSearchParams } from "./deviceQuery.ts";

const sp = (s) => new URLSearchParams(s);
const UUID = "123e4567-e89b-12d3-a456-426614174000";

describe("parseDeviceQuery", () => {
  it("uses defaults for an empty query string", () => {
    assert.deepEqual(parseDeviceQuery(sp("")), DEFAULT_QUERY);
  });

  it("falls back to defaults for hand-edited garbage", () => {
    assert.deepEqual(parseDeviceQuery(sp("page=abc&sort=foo&category=x")), DEFAULT_QUERY);
    assert.equal(parseDeviceQuery(sp("page=0")).page, 1);
    assert.equal(parseDeviceQuery(sp("page=-3")).page, 1);
    assert.equal(parseDeviceQuery(sp("page=2.5")).page, 1);
    assert.equal(parseDeviceQuery(sp("page=500000000000000000")).page, 1);
    assert.equal(parseDeviceQuery(sp("page=1000001")).page, 1);
    assert.equal(parseDeviceQuery(sp("page=1000000")).page, 1000000);
  });

  it("keeps valid values and trims/limits the search text", () => {
    const q = parseDeviceQuery(sp("q=%20m%C3%A1y%20b%C6%A1m%20&sort=price_desc&page=3&category=" + UUID.toUpperCase()));
    assert.deepEqual(q, { q: "máy bơm", sort: "price_desc", page: 3, category: UUID });
    assert.equal(parseDeviceQuery(sp("q=" + "a".repeat(150))).q.length, 100);
  });
});

describe("toSearchParams", () => {
  it("omits defaults and round-trips", () => {
    assert.equal(toSearchParams(DEFAULT_QUERY), "");
    const q = { q: "đèn 50%", category: UUID, sort: "name_asc", page: 2 };
    assert.deepEqual(parseDeviceQuery(new URLSearchParams(toSearchParams(q))), q);
    assert.equal(toSearchParams({ ...DEFAULT_QUERY, page: 1, sort: "price_asc" }), "sort=price_asc");
  });
});

describe("apiListPath", () => {
  it("encodes Vietnamese text and always sends paging and language", () => {
    const path = apiListPath({ q: "máy bơm", category: UUID, sort: "price_asc", page: 2 }, 12, "en");
    const url = new URL("http://x" + path);
    assert.equal(url.pathname, "/devices");
    assert.equal(url.searchParams.get("q"), "máy bơm");
    assert.equal(url.searchParams.get("category"), UUID);
    assert.equal(url.searchParams.get("sort"), "price_asc");
    assert.equal(url.searchParams.get("page"), "2");
    assert.equal(url.searchParams.get("pageSize"), "12");
    assert.equal(url.searchParams.get("lang"), "en");
  });

  it("leaves out empty filters", () => {
    const url = new URL("http://x" + apiListPath(DEFAULT_QUERY, 20, "vi"));
    assert.equal(url.searchParams.has("q"), false);
    assert.equal(url.searchParams.has("category"), false);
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
