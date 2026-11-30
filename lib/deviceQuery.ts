import type { Device, DevicePage, FacetBrand, FacetCategory, FacetValue } from "./devices";

export type SortOrder = "newest" | "price_asc" | "price_desc" | "power_asc" | "power_desc" | "capacity_asc" | "capacity_desc" | "name_asc";
export const SORTS: SortOrder[] = ["newest", "price_asc", "price_desc", "power_asc", "power_desc", "capacity_asc", "capacity_desc", "name_asc"];

export type PowerRange = "" | "0-5" | "5-10" | "10-20" | "20-50" | "50-";
export const POWER_RANGES: Exclude<PowerRange, "">[] = ["0-5", "5-10", "10-20", "20-50", "50-"];

export type CapacityRange = "" | "0-10" | "10-15" | "15-";
export const CAPACITY_RANGES: Exclude<CapacityRange, "">[] = ["0-10", "10-15", "15-"];

const CAPACITY_BOUNDS: Record<Exclude<CapacityRange, "">, { min?: number; max?: number }> = {
  "0-10": { max: 10 },
  "10-15": { min: 10, max: 15 },
  "15-": { min: 15 },
};

const POWER_BOUNDS: Record<Exclude<PowerRange, "">, { min?: number; max?: number }> = {
  "0-5": { max: 5 },
  "5-10": { min: 5, max: 10 },
  "10-20": { min: 10, max: 20 },
  "20-50": { min: 20, max: 50 },
  "50-": { min: 50 },
};

/** The list state that lives in the URL (/products?q=&category=&brand=&type=&phase=&power=&sort=&page=). */
export interface DeviceQuery {
  q: string;
  /** "" = all categories */
  category: string;
  /** "" = all brands */
  brand: string;
  type: string;
  phase: string;
  power: PowerRange;
  /** battery capacity in kWh */
  capacity: CapacityRange;
  sort: SortOrder;
  page: number;
}

export const DEFAULT_QUERY: DeviceQuery = {
  q: "",
  category: "",
  brand: "",
  type: "",
  phase: "",
  power: "",
  capacity: "",
  sort: "newest",
  page: 1,
};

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
  const brand = sp.get("brand") ?? "";
  const power = sp.get("power") ?? "";
  const capacity = sp.get("capacity") ?? "";
  return {
    q: (sp.get("q") ?? "").trim().slice(0, MAX_Q),
    category: UUID_RE.test(category) ? category.toLowerCase() : "",
    brand: UUID_RE.test(brand) ? brand.toLowerCase() : "",
    type: (sp.get("type") ?? "").trim().slice(0, MAX_Q),
    phase: (sp.get("phase") ?? "").trim().slice(0, MAX_Q),
    power: (POWER_RANGES as string[]).includes(power) ? (power as PowerRange) : "",
    capacity: (CAPACITY_RANGES as string[]).includes(capacity) ? (capacity as CapacityRange) : "",
    sort: (SORTS as string[]).includes(sort) ? (sort as SortOrder) : DEFAULT_QUERY.sort,
    page: /^\d+$/.test(page) && Number(page) >= 1 && Number(page) <= MAX_PAGE ? Number(page) : 1,
  };
}

/** The query string for the URL, without defaults ("" when nothing is set). */
export function toSearchParams(q: DeviceQuery): string {
  const p = new URLSearchParams();
  if (q.q) p.set("q", q.q);
  if (q.category) p.set("category", q.category);
  if (q.brand) p.set("brand", q.brand);
  if (q.type) p.set("type", q.type);
  if (q.phase) p.set("phase", q.phase);
  if (q.power) p.set("power", q.power);
  if (q.capacity) p.set("capacity", q.capacity);
  if (q.sort !== DEFAULT_QUERY.sort) p.set("sort", q.sort);
  if (q.page > 1) p.set("page", String(q.page));
  return p.toString();
}

/** The API path (relative to API_BASE_URL) that returns this page. */
export function apiListPath(q: DeviceQuery, pageSize: number, lang: "vi" | "en", isAdmin = false): string {
  const p = new URLSearchParams();
  if (q.q) p.set("q", q.q);
  if (q.category) p.set("category", q.category);
  if (q.brand) p.set("brand", q.brand);
  if (q.type) p.set("type", q.type);
  if (q.phase) p.set("phase", q.phase);
  if (q.power) {
    const bounds = POWER_BOUNDS[q.power];
    if (bounds.min !== undefined) p.set("powerMin", String(bounds.min));
    if (bounds.max !== undefined) p.set("powerMax", String(bounds.max));
  }
  if (q.capacity) {
    const bounds = CAPACITY_BOUNDS[q.capacity];
    if (bounds.min !== undefined) p.set("capacityMin", String(bounds.min));
    if (bounds.max !== undefined) p.set("capacityMax", String(bounds.max));
  }
  p.set("sort", q.sort);
  p.set("page", String(q.page));
  p.set("pageSize", String(pageSize));
  p.set("lang", lang);
  if (isAdmin) p.set("admin", "1");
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
    const hay = fold([d.nameVi, d.nameEn, d.shortDescVi, d.shortDescEn, d.category?.nameVi, d.category?.nameEn, d.brand?.name].join(" "));
    return hay.includes(needle);
  });
  const facets = new Map<string, FacetCategory>();
  const brandFacets = new Map<string, FacetBrand>();
  const typeFacets = new Map<string, FacetValue>();
  const phaseFacets = new Map<string, FacetValue>();
  for (const d of matching) {
    if (d.category) {
      const f = facets.get(d.category._id) ?? { _id: d.category._id, nameVi: d.category.nameVi, nameEn: d.category.nameEn, count: 0 };
      f.count++;
      facets.set(d.category._id, f);
    }
    if (d.brand) {
      const b = brandFacets.get(d.brand._id) ?? { _id: d.brand._id, name: d.brand.name, count: 0 };
      b.count++;
      brandFacets.set(d.brand._id, b);
    }
    if (d.specs?.inverterType) {
      const t = typeFacets.get(d.specs.inverterType) ?? { value: d.specs.inverterType, count: 0 };
      t.count++;
      typeFacets.set(d.specs.inverterType, t);
    }
    if (d.specs?.phase) {
      const ph = phaseFacets.get(d.specs.phase) ?? { value: d.specs.phase, count: 0 };
      ph.count++;
      phaseFacets.set(d.specs.phase, ph);
    }
  }
  const bounds = q.power ? POWER_BOUNDS[q.power] : undefined;
  const capBounds = q.capacity ? CAPACITY_BOUNDS[q.capacity] : undefined;
  const filtered = matching.filter((d) => {
    if (q.category && d.category?._id !== q.category) return false;
    if (q.brand && d.brand?._id !== q.brand) return false;
    if (q.type && d.specs?.inverterType !== q.type) return false;
    if (q.phase && d.specs?.phase !== q.phase) return false;
    if (bounds) {
      const pw = d.specs?.powerKw;
      if (pw === undefined) return false;
      if (bounds.min !== undefined && pw < bounds.min) return false;
      if (bounds.max !== undefined && pw > bounds.max) return false;
    }
    if (capBounds) {
      const cap = d.batterySpecs?.capacityKwh;
      if (cap === undefined) return false;
      if (capBounds.min !== undefined && cap < capBounds.min) return false;
      if (capBounds.max !== undefined && cap > capBounds.max) return false;
    }
    return true;
  });
  const priceCmp = (a: Device, b: Device, dir: 1 | -1) => (a.price > 0 && b.price > 0 ? (a.price - b.price) * dir : Number(a.price <= 0) - Number(b.price <= 0));
  const powerCmp = (a: Device, b: Device, dir: 1 | -1) => {
    const pa = a.specs?.powerKw;
    const pb = b.specs?.powerKw;
    if (pa !== undefined && pb !== undefined) return (pa - pb) * dir;
    return Number(pa === undefined) - Number(pb === undefined);
  };
  const capacityCmp = (a: Device, b: Device, dir: 1 | -1) => {
    const ca = a.batterySpecs?.capacityKwh;
    const cb = b.batterySpecs?.capacityKwh;
    if (ca !== undefined && cb !== undefined) return (ca - cb) * dir;
    return Number(ca === undefined) - Number(cb === undefined);
  };
  const sorted = [...filtered].sort((a, b) => {
    switch (q.sort) {
      case "price_asc":
        return priceCmp(a, b, 1);
      case "price_desc":
        return priceCmp(a, b, -1);
      case "power_asc":
        return powerCmp(a, b, 1);
      case "power_desc":
        return powerCmp(a, b, -1);
      case "capacity_asc":
        return capacityCmp(a, b, 1);
      case "capacity_desc":
        return capacityCmp(a, b, -1);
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
    facets: {
      categories: [...facets.values()],
      brands: [...brandFacets.values()],
      types: [...typeFacets.values()],
      phases: [...phaseFacets.values()],
    },
  };
}
