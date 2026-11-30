// One-off, insert-only load of the FoxESS price list (Việt Nam Solar, 19/10/2026) into the catalog.
// Cost price = the retail ("Giá bán lẻ") column. Specs: FoxESS P100E V1.4, ET10 V1.0 and ET16 V1.0 datasheets;
// P160 phase is inferred (same 5-10 kW single-phase family as P100E, no P160 datasheet found).
import type pg from "pg";
import { autoShortDesc, batteryShortDesc, compose, composeBattery } from "../naming.ts";

const TYPE = "Hybrid tích hợp pin";
const PHASE = "1 pha";
const WARRANTY_VI = "Bảo hành 10 năm.";
const WARRANTY_EN = "10-year warranty.";

type Aio = { kind: "aio"; code: string; kw: number; mppt: number; battKwh: number; usableKwh: string; cost: number; expand: [string, string] };
type Batt = { kind: "battery"; code: string; kwh: number; usableKwh: string; maxKwh: string; cost: number; vi: string; en: string };
export type FoxessProduct = Aio | Batt;

const p100Expand: [string, string] = ["Mở rộng DC tối đa 3 pin ET10.", "DC expansion with up to 3 ET10 batteries."];
const p160Expand: [string, string] = ["Tương thích pin mở rộng ET10 và ET16.", "Compatible with ET10 and ET16 expansion batteries."];

export const FOXESS_PRODUCTS: FoxessProduct[] = [
  { kind: "aio", code: "P100E-6-H", kw: 6, mppt: 2, battKwh: 10.24, usableKwh: "9,728", cost: 65_200_000, expand: p100Expand },
  { kind: "aio", code: "P100E-8-H", kw: 8, mppt: 3, battKwh: 10.24, usableKwh: "9,728", cost: 67_200_000, expand: p100Expand },
  { kind: "aio", code: "P100E-10-H", kw: 10, mppt: 3, battKwh: 10.24, usableKwh: "9,728", cost: 71_600_000, expand: p100Expand },
  { kind: "aio", code: "P160-6-H", kw: 6, mppt: 2, battKwh: 15.36, usableKwh: "14,592", cost: 82_400_000, expand: p160Expand },
  { kind: "aio", code: "P160-8-H", kw: 8, mppt: 3, battKwh: 15.36, usableKwh: "14,592", cost: 88_700_000, expand: p160Expand },
  { kind: "aio", code: "P160-10-H", kw: 10, mppt: 3, battKwh: 15.36, usableKwh: "14,592", cost: 94_900_000, expand: p160Expand },
  {
    kind: "battery", code: "ET10", kwh: 10.24, usableKwh: "9,728", maxKwh: "40,96", cost: 45_600_000,
    vi: "Pin lưu trữ cao áp LFP ET10, tương thích P100E và P160. Dung lượng danh định 10,24 kWh, dùng thực tế 9,728 kWh (xả sâu 95%). Ghép song song tối đa 4 khối (40,96 kWh). Chuẩn IP66, lắp sàn hoặc treo tường. " + WARRANTY_VI,
    en: "ET10 high-voltage LFP storage battery, compatible with P100E and P160. Nominal energy 10.24 kWh, 9.728 kWh usable (95% DoD). Up to 4 units in parallel (40.96 kWh). IP66, floor or wall mounting. " + WARRANTY_EN,
  },
  {
    kind: "battery", code: "ET16", kwh: 15.36, usableKwh: "14,592", maxKwh: "61,44", cost: 70_200_000,
    vi: "Pin lưu trữ cao áp LFP ET16, tương thích P160 và P100E. Dung lượng danh định 15,36 kWh, dùng thực tế 14,592 kWh (xả sâu 95%). Ghép song song tối đa 4 khối (61,44 kWh). Chuẩn IP66. " + WARRANTY_VI,
    en: "ET16 high-voltage LFP storage battery, compatible with P160 and P100E. Nominal energy 15.36 kWh, 14.592 kWh usable (95% DoD). Up to 4 units in parallel (61.44 kWh). IP66. " + WARRANTY_EN,
  },
];

const dot = (s: string) => s.replace(",", ".");

function aioDescriptions(p: Aio): [string, string] {
  const kwh = String(p.battKwh).replace(".", ",");
  return [
    `Biến tần lưu trữ all-in-one ${p.code} của FoxESS, ${p.kw} kW, 1 pha: tích hợp sẵn pin LFP ${kwh} kWh (dùng thực tế ${p.usableKwh} kWh, xả sâu 95%). ${p.mppt} MPPT, kèm CT hỗ trợ Zero Export, chuẩn IP66. ${p.expand[0]} ${WARRANTY_VI}`,
    `FoxESS ${p.code} all-in-one hybrid inverter, ${p.kw} kW, single phase, with a built-in ${p.battKwh} kWh LFP battery (${dot(p.usableKwh)} kWh usable, 95% DoD). ${p.mppt} MPPT, CT included for Zero Export, IP66. ${p.expand[1]} ${WARRANTY_EN}`,
  ];
}

// Brand names match ignoring case, accents and spaces, so "Fox ESS" is the same brand as "FoxESS".
async function ensureBrand(db: pg.ClientBase): Promise<string> {
  const sel = await db.query("SELECT id FROM brands WHERE lower(f_unaccent(replace(name, ' ', ''))) = 'foxess' ORDER BY created_at LIMIT 1");
  if (sel.rows.length > 0) return sel.rows[0].id;
  return (await db.query("INSERT INTO brands (name) VALUES ('FoxESS') RETURNING id")).rows[0].id;
}

// Oldest live category of a spec type, created when missing.
async function ensureCategory(db: pg.ClientBase, specType: "inverter" | "battery", nameVi: string, nameEn: string): Promise<string> {
  const sel = await db.query("SELECT id FROM device_categories WHERE spec_type = $1 AND deleted_at IS NULL ORDER BY created_at, id LIMIT 1", [specType]);
  if (sel.rows.length > 0) return sel.rows[0].id;
  return (
    await db.query("INSERT INTO device_categories (name_vi, name_en, en_status, spec_type) VALUES ($1,$2,'ok',$3) RETURNING id", [nameVi, nameEn, specType])
  ).rows[0].id;
}

// Insert-only: a product whose brand + model code already exists (trashed included) is skipped, never changed.
export async function seedFoxess(db: pg.ClientBase): Promise<{ created: string[]; skipped: string[] }> {
  const created: string[] = [];
  const skipped: string[] = [];
  await db.query("BEGIN");
  try {
    const brandId = await ensureBrand(db);
    const invCat = await ensureCategory(db, "inverter", "Biến tần", "Inverter");
    const batCat = await ensureCategory(db, "battery", "Pin lưu trữ", "Energy storage battery");
    for (const p of FOXESS_PRODUCTS) {
      const dup = await db.query("SELECT 1 FROM devices WHERE brand_id = $1 AND lower(model_code) = lower($2)", [brandId, p.code]);
      if (dup.rows.length > 0) {
        skipped.push(p.code);
        continue;
      }
      let names: { vi: string; en: string }, short: [string, string], desc: [string, string], categoryId: string;
      if (p.kind === "aio") {
        names = compose(TYPE, "FoxESS", p.kw, p.code);
        short = autoShortDesc(TYPE, PHASE, p.kw);
        desc = aioDescriptions(p);
        categoryId = invCat;
      } else {
        names = composeBattery(p.kwh, "FoxESS", p.code);
        short = batteryShortDesc("LFP", p.kwh, 204.8);
        desc = [p.vi, p.en];
        categoryId = batCat;
      }
      const id = (
        await db.query(
          `INSERT INTO devices (name_vi, name_en, cost_price, short_desc_vi, short_desc_en, description_vi, description_en, img_src, category_id, brand_id, en_status, model_code)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'',$8,$9,'ok',$10) RETURNING id`,
          [names.vi, names.en, p.cost, short[0], short[1], desc[0], desc[1], categoryId, brandId, p.code],
        )
      ).rows[0].id;
      if (p.kind === "aio") {
        await db.query("INSERT INTO inverter_specs (device_id, power_kw, phase, inverter_type) VALUES ($1,$2,$3,$4)", [id, p.kw, PHASE, TYPE]);
      } else {
        await db.query("INSERT INTO battery_specs (device_id, capacity_kwh, voltage_v, battery_type, dod_percent) VALUES ($1,$2,204.8,'LFP',95)", [id, p.kwh]);
      }
      created.push(p.code);
    }
    await db.query("COMMIT");
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
  return { created, skipped };
}
