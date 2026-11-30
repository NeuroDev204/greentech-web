import { query } from "../db.ts";
import { fail, parseUUID } from "../http.ts";
import { fromPG } from "../pgerr.ts";
import { deviceSelect, mapDevice, salePriceSql, type Device } from "./store.ts";

const MAX_QUERY_RUNES = 100;
const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 1_000_000;
export const DEFAULT_PAGE_SIZE = 12;

export type ListParams = {
  q: string;
  categoryId: string;
  brandId: string;
  type: string;
  phase: string;
  powerMin: number | null;
  powerMax: number | null;
  capacityMin: number | null;
  capacityMax: number | null;
  sort: string;
  lang: "vi" | "en";
  page: number;
  pageSize: number;
};

// A whitelist: the chosen fragment is concatenated into SQL, user input never is.
const orderBy: Record<string, Record<string, string>> = {
  newest: { "": "d.created_at DESC, d.id" },
  // sale price = salePriceSql (cost + category percent, rounded up); devices without a price ("Liên hệ báo giá") always last
  price_asc: { "": `(d.cost_price IS NULL), ${salePriceSql} ASC, d.id` },
  price_desc: { "": `(d.cost_price IS NULL), ${salePriceSql} DESC, d.id` },
  // devices without inverter specs (NULL power_kw) always last
  power_asc: { "": "(s.power_kw IS NULL), s.power_kw ASC, d.id" },
  power_desc: { "": "(s.power_kw IS NULL), s.power_kw DESC, d.id" },
  // devices without battery specs (NULL capacity) always last
  capacity_asc: { "": "(bs.capacity_kwh IS NULL), bs.capacity_kwh ASC, d.id" },
  capacity_desc: { "": "(bs.capacity_kwh IS NULL), bs.capacity_kwh DESC, d.id" },
  name_asc: {
    vi: "lower(f_unaccent(d.name_vi)), d.name_vi, d.id",
    en: "lower(f_unaccent(COALESCE(NULLIF(d.name_en, ''), d.name_vi))), COALESCE(NULLIF(d.name_en, ''), d.name_vi), d.id",
  },
};

const runes = (s: string) => [...s].length;

function parsePower(s: string): number | null {
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return null;
  const f = Number(s);
  return Number.isFinite(f) && f >= 0 ? f : null;
}

function parseInteger(s: string, max: number): number | null {
  if (!/^[+-]?\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= max ? n : null;
}

// Validates the query string; every problem is reported at once.
export function parseListParams(params: URLSearchParams, defaultSize: number): ListParams {
  const p: ListParams = {
    q: (params.get("q") ?? "").trim(),
    categoryId: "",
    brandId: "",
    type: (params.get("type") ?? "").trim(),
    phase: (params.get("phase") ?? "").trim(),
    powerMin: null,
    powerMax: null,
    capacityMin: null,
    capacityMax: null,
    sort: "newest",
    lang: "vi",
    page: 1,
    pageSize: defaultSize,
  };
  const fe: Record<string, string> = {};
  if (runes(p.q) > MAX_QUERY_RUNES) fe.q = "Từ khoá tối đa 100 ký tự.";
  if (runes(p.type) > MAX_QUERY_RUNES) fe.type = "Loại biến tần tối đa 100 ký tự.";
  if (runes(p.phase) > MAX_QUERY_RUNES) fe.phase = "Số pha tối đa 100 ký tự.";
  const c = params.get("category") ?? "";
  if (c !== "") {
    try {
      p.categoryId = parseUUID(c);
    } catch {
      fe.category = "Danh mục không hợp lệ.";
    }
  }
  const b = params.get("brand") ?? "";
  if (b !== "") {
    try {
      p.brandId = parseUUID(b);
    } catch {
      fe.brand = "Hãng không hợp lệ.";
    }
  }
  const pmin = (params.get("powerMin") ?? "").trim();
  if (pmin !== "") {
    p.powerMin = parsePower(pmin);
    if (p.powerMin === null) fe.powerMin = "Công suất tối thiểu phải là số không âm.";
  }
  const pmax = (params.get("powerMax") ?? "").trim();
  if (pmax !== "") {
    p.powerMax = parsePower(pmax);
    if (p.powerMax === null) fe.powerMax = "Công suất tối đa phải là số không âm.";
  }
  if (p.powerMin !== null && p.powerMax !== null && p.powerMin > p.powerMax) {
    fe.powerMin = "Công suất tối thiểu không được lớn hơn công suất tối đa.";
  }
  const cmin = (params.get("capacityMin") ?? "").trim();
  if (cmin !== "") {
    p.capacityMin = parsePower(cmin);
    if (p.capacityMin === null) fe.capacityMin = "Dung lượng tối thiểu phải là số không âm.";
  }
  const cmax = (params.get("capacityMax") ?? "").trim();
  if (cmax !== "") {
    p.capacityMax = parsePower(cmax);
    if (p.capacityMax === null) fe.capacityMax = "Dung lượng tối đa phải là số không âm.";
  }
  if (p.capacityMin !== null && p.capacityMax !== null && p.capacityMin > p.capacityMax) {
    fe.capacityMin = "Dung lượng tối thiểu không được lớn hơn dung lượng tối đa.";
  }
  const sort = params.get("sort") ?? "";
  if (sort !== "") {
    if (!Object.hasOwn(orderBy, sort)) fe.sort = "Kiểu sắp xếp không hợp lệ.";
    else p.sort = sort;
  }
  const lang = params.get("lang") ?? "";
  if (lang !== "") {
    if (lang !== "vi" && lang !== "en") fe.lang = "Ngôn ngữ phải là vi hoặc en.";
    else p.lang = lang;
  }
  const page = params.get("page") ?? "";
  if (page !== "") {
    const n = parseInteger(page, MAX_PAGE);
    if (n === null) fe.page = "Số trang phải là số nguyên từ 1 đến 1.000.000.";
    else p.page = n;
  }
  const size = params.get("pageSize") ?? "";
  if (size !== "") {
    const n = parseInteger(size, MAX_PAGE_SIZE);
    if (n === null) fe.pageSize = "Số mục mỗi trang phải từ 1 đến 100.";
    else p.pageSize = n;
  }
  if (Object.keys(fe).length > 0) throw fail("INVALID_QUERY", "Tham số tìm kiếm không hợp lệ.").withFields(fe);
  return p;
}

// Makes user text match literally inside a LIKE pattern.
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => "\\" + m);

export type Facets = {
  categories: { _id: string; nameVi: string; nameEn: string; count: number }[];
  brands: { _id: string; name: string; count: number }[];
  types: { value: string; count: number }[];
  phases: { value: string; count: number }[];
  batteryTypes: { value: string; count: number }[];
};

export type DevicePage = {
  items: Device[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  facets: Facets;
};

// Matches device text, category name, or brand name (accent- and case-insensitively) against pattern $n.
export const searchCond = (n: number) =>
  `(d.search_text LIKE lower(f_unaccent($${n})) OR lower(f_unaccent(c.name_vi || ' ' || c.name_en)) LIKE lower(f_unaccent($${n})) OR lower(f_unaccent(COALESCE(b.name, ''))) LIKE lower(f_unaccent($${n})))`;

async function run(sql: string, params: unknown[]) {
  try {
    return (await query(sql, params)).rows;
  } catch (e) {
    throw fromPG(e);
  }
}

async function listFacets(where: string, args: unknown[]): Promise<Facets> {
  const specJoin = `FROM devices d JOIN device_categories c ON c.id = d.category_id LEFT JOIN brands b ON b.id = d.brand_id
		JOIN inverter_specs s ON s.device_id = d.id`;
  const batSpecJoin = `FROM devices d JOIN device_categories c ON c.id = d.category_id LEFT JOIN brands b ON b.id = d.brand_id
		JOIN battery_specs bs ON bs.device_id = d.id`;
  const [cats, brands, types, phases, batteryTypes] = await Promise.all([
    run(`SELECT c.id::text, c.name_vi, c.name_en, count(*)
		FROM devices d JOIN device_categories c ON c.id = d.category_id LEFT JOIN brands b ON b.id = d.brand_id
		WHERE ${where} GROUP BY c.id ORDER BY c.created_at, c.id`, args),
    run(`SELECT b.id::text, b.name, count(*)
		FROM devices d JOIN device_categories c ON c.id = d.category_id JOIN brands b ON b.id = d.brand_id
		WHERE ${where} GROUP BY b.id ORDER BY lower(f_unaccent(b.name)), b.name, b.id`, args),
    run(`SELECT s.inverter_type, count(*)
		${specJoin}
		WHERE ${where} AND s.inverter_type <> '' GROUP BY s.inverter_type ORDER BY lower(f_unaccent(s.inverter_type)), s.inverter_type`, args),
    run(`SELECT s.phase, count(*)
		${specJoin}
		WHERE ${where} AND s.phase <> '' GROUP BY s.phase ORDER BY lower(f_unaccent(s.phase)), s.phase`, args),
    run(`SELECT bs.battery_type, count(*)
		${batSpecJoin}
		WHERE ${where} GROUP BY bs.battery_type ORDER BY lower(f_unaccent(bs.battery_type)), bs.battery_type`, args),
  ]);
  return {
    categories: cats.map((r) => ({ _id: r.id, nameVi: r.name_vi, nameEn: r.name_en, count: Number(r.count) })),
    brands: brands.map((r) => ({ _id: r.id, name: r.name, count: Number(r.count) })),
    types: types.map((r) => ({ value: r.inverter_type, count: Number(r.count) })),
    phases: phases.map((r) => ({ value: r.phase, count: Number(r.count) })),
    batteryTypes: batteryTypes.map((r) => ({ value: r.battery_type, count: Number(r.count) })),
  };
}

// One page of live devices in live categories matching p, plus facet counts
// computed over the text filter only (so filter chips keep their counts).
export async function listDevices(p: ListParams): Promise<DevicePage> {
  const args: unknown[] = [];
  let where = "d.deleted_at IS NULL AND c.deleted_at IS NULL";
  if (p.q !== "") {
    args.push("%" + escapeLike(p.q) + "%");
    where += " AND " + searchCond(1);
  }
  const facets = await listFacets(where, args);

  const add = (cond: string, v: unknown) => {
    args.push(v);
    where += ` AND ${cond} $${args.length}`;
  };
  if (p.categoryId) add("d.category_id =", p.categoryId);
  if (p.brandId) add("d.brand_id =", p.brandId);
  if (p.type) add("s.inverter_type =", p.type);
  if (p.phase) add("s.phase =", p.phase);
  if (p.powerMin !== null) add("s.power_kw >=", p.powerMin);
  if (p.powerMax !== null) add("s.power_kw <=", p.powerMax);
  if (p.capacityMin !== null) add("bs.capacity_kwh >=", p.capacityMin);
  if (p.capacityMax !== null) add("bs.capacity_kwh <=", p.capacityMax);

  const totalRows = await run(`SELECT count(*)
		FROM devices d JOIN device_categories c ON c.id = d.category_id
		LEFT JOIN brands b ON b.id = d.brand_id LEFT JOIN inverter_specs s ON s.device_id = d.id
		LEFT JOIN battery_specs bs ON bs.device_id = d.id
		WHERE ${where}`, args);
  const total = Number(totalRows[0].count);

  const order = p.sort === "name_asc" ? orderBy.name_asc[p.lang] : orderBy[p.sort][""];
  args.push(p.pageSize, (p.page - 1) * p.pageSize);
  const n = args.length;
  const rows = await run(`${deviceSelect} WHERE ${where} ORDER BY ${order} LIMIT $${n - 1} OFFSET $${n}`, args);
  return {
    items: rows.map(mapDevice),
    page: p.page,
    pageSize: p.pageSize,
    total,
    totalPages: Math.floor((total + p.pageSize - 1) / p.pageSize),
    facets,
  };
}

// A live device in a live category, or null.
export async function getDevice(id: string): Promise<Device | null> {
  const rows = await run(`${deviceSelect} WHERE d.id = $1 AND d.deleted_at IS NULL AND c.deleted_at IS NULL`, [id]);
  return rows.length ? mapDevice(rows[0]) : null;
}
