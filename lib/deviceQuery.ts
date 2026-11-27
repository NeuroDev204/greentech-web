import type { Device, DevicePage, FacetCategory } from "./devices";

export type SortOrder = "newest" | "price_asc" | "price_desc" | "name_asc";
export const SORTS: SortOrder[] = ["newest", "price_asc", "price_desc", "name_asc"];

/** The list state that lives in the URL (/products?q=&category=&sort=&page=). */
export interface DeviceQuery {
  q: string;
  /** "" = all categories */
  category: string;
  sort: SortOrder;
  page: number;
}

export const DEFAULT_QUERY: DeviceQuery = { q: "", category: "", sort: "newest", page: 1 };

export interface CategoryOption {
  id: string;
  name: string;
  count: number;
}

const MAX_Q = 100;
const MAX_PAGE = 1_000_000; // the API rejects anything larger
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads the URL, replacing anything hand-edited into nonsense with the default. */
export function parseDeviceQuery(sp: URLSearchParams): DeviceQuery {
  const sort = sp.get("sort") ?? "";
  const page = sp.get("page") ?? "";
  const category = sp.get("category") ?? "";
  return {
    q: (sp.get("q") ?? "").trim().slice(0, MAX_Q),
    category: UUID_RE.test(category) ? category.toLowerCase() : "",
    sort: (SORTS as string[]).includes(sort) ? (sort as SortOrder) : DEFAULT_QUERY.sort,
    page: /^\d+$/.test(page) && Number(page) >= 1 && Number(page) <= MAX_PAGE ? Number(page) : 1,
  };
}

/** The query string for the URL, without defaults ("" when nothing is set). */
export function toSearchParams(q: DeviceQuery): string {
  const p = new URLSearchParams();
  if (q.q) p.set("q", q.q);
  if (q.category) p.set("category", q.category);
  if (q.sort !== DEFAULT_QUERY.sort) p.set("sort", q.sort);
  if (q.page > 1) p.set("page", String(q.page));
  return p.toString();
}

/** The API path (relative to API_BASE_URL) that returns this page. */
export function apiListPath(q: DeviceQuery, pageSize: number, lang: "vi" | "en"): string {
  const p = new URLSearchParams();
  if (q.q) p.set("q", q.q);
  if (q.category) p.set("category", q.category);
  p.set("sort", q.sort);
  p.set("page", String(q.page));
  p.set("pageSize", String(pageSize));
  p.set("lang", lang);
  return "/devices?" + p.toString();
}

export function facetOptions(facets: FacetCategory[], lang: "vi" | "en"): CategoryOption[] {
  return facets.map((c) => ({
    id: c._id,
    name: lang === "vi" ? c.nameVi || c.nameEn : c.nameEn || c.nameVi,
    count: c.count,
  }));
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

/**
 * Accepts the current API page as-is. During a deploy the web app can briefly meet the previous API,
 * which returned every device as a bare array; that is filtered, sorted and paged here instead.
 */
export function normalizeDevicePage(data: unknown, q: DeviceQuery, pageSize: number): DevicePage {
  if (data && typeof data === "object" && !Array.isArray(data) && "items" in data) return data as DevicePage;
  const all: Device[] = Array.isArray(data) ? (data as Device[]) : [];
  const needle = fold(q.q);
  const matching = all.filter((d) => {
    if (!needle) return true;
    const hay = fold([d.nameVi, d.nameEn, d.shortDescVi, d.shortDescEn, d.category?.nameVi, d.category?.nameEn].join(" "));
    return hay.includes(needle);
  });
  const facets = new Map<string, FacetCategory>();
  for (const d of matching) {
    if (!d.category) continue;
    const f = facets.get(d.category._id) ?? { _id: d.category._id, nameVi: d.category.nameVi, nameEn: d.category.nameEn, count: 0 };
    f.count++;
    facets.set(d.category._id, f);
  }
  const filtered = matching.filter((d) => !q.category || d.category?._id === q.category);
  const priceCmp = (a: Device, b: Device, dir: 1 | -1) => (a.price > 0 && b.price > 0 ? (a.price - b.price) * dir : Number(a.price <= 0) - Number(b.price <= 0));
  const sorted = [...filtered].sort((a, b) => {
    switch (q.sort) {
      case "price_asc":
        return priceCmp(a, b, 1);
      case "price_desc":
        return priceCmp(a, b, -1);
      case "name_asc":
        return fold(a.nameVi).localeCompare(fold(b.nameVi));
      default:
        return b.createdAt.localeCompare(a.createdAt);
    }
  });
  const total = sorted.length;
  const start = (q.page - 1) * pageSize;
  return {
    items: sorted.slice(start, start + pageSize),
    page: q.page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
    facets: { categories: [...facets.values()] },
  };
}
