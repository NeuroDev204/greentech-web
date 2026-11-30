import { query } from "../db.ts";
import { fromPG } from "../pgerr.ts";
import { salePrice } from "../../pricing.ts";

export type CategoryRef = { _id: string; nameVi: string; nameEn: string };
export type BrandRef = { _id: string; name: string };
export type InverterSpecs = { powerKw: number; phase: string; inverterType: string };
export type BatterySpecs = { capacityKwh: number; voltageV: number; batteryType: string; dodPercent: number | null };

// The row as read from the database. cost never leaves the server except through toJson(d, true).
export type Device = {
  _id: string;
  nameVi: string;
  nameEn: string;
  price: number; // sale price (cost + category percent, rounded up to 10,000); 0 means "Liên hệ báo giá"
  cost: number | null;
  shortDescVi: string;
  shortDescEn: string;
  descriptionVi: string;
  descriptionEn: string;
  imgSrc: string;
  enStatus: string;
  category: CategoryRef | null;
  createdAt: string;
  updatedAt: string;
  brand: BrandRef | null;
  specs: InverterSpecs | null;
  batterySpecs: BatterySpecs | null;
  modelCode: string;
};

// SQL twin of salePrice() in lib/pricing.ts (price sorts); keep identical. Needs aliases d and c.
export const salePriceSql = "ceil(d.cost_price * (100 + COALESCE(c.markup_percent, 0)) / 1000000) * 10000";

export const deviceCols = `d.id, d.name_vi, d.name_en, d.cost_price, c.markup_percent, d.short_desc_vi, d.short_desc_en,
	d.description_vi, d.description_en, d.img_src, d.en_status, c.id::text AS category_id, c.name_vi AS category_name_vi, c.name_en AS category_name_en, d.created_at, d.updated_at,
	b.id::text AS brand_id, b.name AS brand_name, s.power_kw::float8 AS power_kw, s.phase, s.inverter_type,
	bs.capacity_kwh::float8 AS capacity_kwh, bs.voltage_v::float8 AS voltage_v, bs.battery_type, bs.dod_percent::float8 AS dod_percent, d.model_code`;

export const deviceFrom = ` FROM devices d LEFT JOIN device_categories c ON c.id = d.category_id
	LEFT JOIN brands b ON b.id = d.brand_id LEFT JOIN inverter_specs s ON s.device_id = d.id
	LEFT JOIN battery_specs bs ON bs.device_id = d.id`;

export const deviceSelect = "SELECT " + deviceCols + deviceFrom;

// Maps one row of deviceSelect. pg returns BIGINT/NUMERIC as strings, so money is converted here.
export function mapDevice(r: any): Device {
  const cost = r.cost_price === null ? null : Number(r.cost_price);
  return {
    _id: r.id,
    nameVi: r.name_vi,
    nameEn: r.name_en,
    price: cost === null ? 0 : salePrice(cost, r.markup_percent === null ? 0 : Number(r.markup_percent)),
    cost,
    shortDescVi: r.short_desc_vi,
    shortDescEn: r.short_desc_en,
    descriptionVi: r.description_vi,
    descriptionEn: r.description_en,
    imgSrc: r.img_src,
    enStatus: r.en_status,
    category: r.category_id === null ? null : { _id: r.category_id, nameVi: r.category_name_vi, nameEn: r.category_name_en },
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    brand: r.brand_id === null ? null : { _id: r.brand_id, name: r.brand_name },
    specs: r.power_kw === null ? null : { powerKw: Number(r.power_kw), phase: r.phase, inverterType: r.inverter_type },
    batterySpecs: r.capacity_kwh === null ? null : { capacityKwh: Number(r.capacity_kwh), voltageV: Number(r.voltage_v), batteryType: r.battery_type, dodPercent: r.dod_percent === null ? null : Number(r.dod_percent) },
    modelCode: r.model_code,
  };
}

// The public JSON shape; costPrice is present (omitted when unset) only for admins.
export function toJson(d: Device, admin: boolean): Record<string, unknown> {
  const { cost, ...rest } = d;
  const out: Record<string, unknown> = { ...rest };
  if (admin && cost !== null) out.costPrice = cost;
  return out;
}

// A device in any state (trashed included), or null.
export async function getDeviceAny(id: string): Promise<Device | null> {
  try {
    const r = await query(deviceSelect + " WHERE d.id = $1", [id]);
    return r.rows.length ? mapDevice(r.rows[0]) : null;
  } catch (e) {
    throw fromPG(e);
  }
}
