import type pg from "pg";
import { withTx, query } from "../db.ts";
import { FieldErrors, fail, parseUUID } from "../http.ts";
import { autoShortDesc, batteryShortDesc, compose, composeBattery } from "../naming.ts";
import { fromPG } from "../pgerr.ts";
import { getActiveCategory } from "./categoryStore.ts";
import { deviceSelect, getDeviceAny, mapDevice, type Device } from "./store.ts";

const MAX_PRICE = 1_000_000_000_000;
const MIN_POWER_KW = 0.01;
const MAX_POWER_KW = 999_999.99;
const MAX_DEVICE_NAME = 200;
const MAX_MODEL_CODE = 100;

const NO_CATEGORY = "Vui lòng chọn một danh mục đang hoạt động.";
const NO_BRAND = "Vui lòng chọn một hãng hợp lệ.";
const VALIDATION_MSG = "Dữ liệu chưa hợp lệ, vui lòng kiểm tra các ô được đánh dấu.";

// Tests set this to simulate a change that lands between validation and the write.
export const hooks: { beforeWrite?: () => Promise<void> | void } = {};

export type DeviceInput = {
  nameVi: string;
  nameEn: string; // only set for composed inverter/battery names
  shortDescVi: string;
  shortDescEn: string; // only set when shortDescVi was filled in automatically

  descriptionVi: string;
  cost: number | null;
  modelCode: string;
  specs: { powerKw: number; phase: string; inverterType: string } | null;
  batterySpecs: { capacityKwh: number; voltageV: number; batteryType: string; dodPercent: number | null } | null;
};

export type ParsedDevice = { d: DeviceInput; categoryId: string; brandId: string; imageUrl: string };

export const deviceNotFound = () => fail("DEVICE_NOT_FOUND", "Không tìm thấy thiết bị (có thể đã bị xoá).");

const runes = (s: string) => [...s].length;

async function brandName(id: string): Promise<string | null> {
  try {
    const r = await query("SELECT name FROM brands WHERE id = $1", [id]);
    return r.rows.length ? r.rows[0].name : null;
  } catch (e) {
    throw fromPG(e);
  }
}

function formValue(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

// Validates every field and reports all problems at once. Only Vietnamese texts are read.
export async function parseDeviceForm(form: FormData, needImage: boolean): Promise<ParsedDevice> {
  const val = (k: string) => formValue(form, k);
  const d: DeviceInput = {
    nameVi: val("nameVi").trim(),
    nameEn: "",
    shortDescVi: val("shortDescVi").trim(),
    shortDescEn: "",
    descriptionVi: val("descriptionVi").trim(),
    cost: null,
    modelCode: "",
    specs: null,
    batterySpecs: null,
  };
  const fe = new FieldErrors();
  const price = val("costPrice").trim();
  if (price !== "") {
    const n = /^[+-]?\d+$/.test(price) ? Number(price) : NaN;
    if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE) {
      fe.add("costPrice", "Giá nhập phải là số nguyên từ 0 đến 1.000.000.000.000.");
    } else {
      d.cost = n;
    }
  }

  let categoryId = "";
  let isInverter = false;
  let isBattery = false;
  try {
    categoryId = parseUUID(val("category").trim());
    const cat = await getActiveCategory(categoryId);
    if (!cat) fe.add("category", NO_CATEGORY);
    else {
      isInverter = cat.specType === "inverter";
      isBattery = cat.specType === "battery";
    }
  } catch (e) {
    if ((e as { code?: string }).code !== "INVALID_ID") throw e;
    fe.add("category", NO_CATEGORY);
  }

  if (!isInverter && !isBattery) { // inverter and battery names are composed from brand, specs and code
    if (d.nameVi === "") fe.add("nameVi", "Vui lòng nhập tên thiết bị.");
    else if (runes(d.nameVi) > MAX_DEVICE_NAME) fe.add("nameVi", "Tên thiết bị tối đa 200 ký tự.");
  }

  let brandId = "";
  let brand = "";
  try {
    brandId = parseUUID(val("brand").trim());
    const name = await brandName(brandId);
    if (name === null) fe.add("brand", NO_BRAND);
    else brand = name;
  } catch (e) {
    if ((e as { code?: string }).code !== "INVALID_ID") throw e;
    fe.add("brand", NO_BRAND);
  }

  const code = val("modelCode").split(/\s+/).filter(Boolean).join(" ");
  if (isInverter || isBattery) {
    if (code === "") fe.add("modelCode", "Vui lòng nhập mã sản phẩm.");
    else if (runes(code) > MAX_MODEL_CODE) fe.add("modelCode", "Mã sản phẩm tối đa 100 ký tự.");
    d.modelCode = code;
  }
  // The decimal number in a form field ("10,24" or "10.24"), or NaN.
  const decimal = (k: string) => {
    const s = val(k).trim().replaceAll(",", ".");
    return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
  };

  if (isBattery) {
    const capacityKwh = decimal("capacityKwh");
    if (!(capacityKwh >= 0.01 && capacityKwh <= 999_999.99)) fe.add("capacityKwh", "Dung lượng phải từ 0.01 đến 999.999,99 kWh.");
    const voltageV = decimal("voltageV");
    if (!(voltageV >= 0.1 && voltageV <= 9_999_999.9)) fe.add("voltageV", "Điện áp phải từ 0.1 đến 9.999.999,9 V.");
    const batteryType = val("batteryType").trim();
    if (batteryType === "") fe.add("batteryType", "Vui lòng nhập loại pin.");
    let dodPercent: number | null = null;
    if (val("dodPercent").trim() !== "") {
      dodPercent = decimal("dodPercent");
      if (!(dodPercent > 0 && dodPercent <= 100)) fe.add("dodPercent", "DoD phải lớn hơn 0 và tối đa 100%.");
    }
    if (capacityKwh >= 0.01 && voltageV >= 0.1 && batteryType !== "" && code !== "") {
      d.batterySpecs = { capacityKwh, voltageV, batteryType, dodPercent };
      const names = composeBattery(capacityKwh, brand, code);
      d.nameVi = names.vi;
      d.nameEn = names.en;
      if (d.shortDescVi === "") [d.shortDescVi, d.shortDescEn] = batteryShortDesc(batteryType, capacityKwh, voltageV);
    }
  }

  if (isInverter) {
    let powerKw = 0;
    const powerStr = val("powerKw").trim();
    if (powerStr === "") {
      fe.add("powerKw", "Vui lòng nhập công suất (kW).");
    } else {
      const s = powerStr.replaceAll(",", ".");
      const v = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s) ? Number(s) : NaN;
      if (!Number.isFinite(v) || v < MIN_POWER_KW || v > MAX_POWER_KW) {
        fe.add("powerKw", "Công suất phải từ 0.01 đến 999.999,99 kW.");
      } else {
        powerKw = v;
      }
    }
    const phase = val("phase").trim();
    if (phase === "") fe.add("phase", "Vui lòng nhập số pha.");
    const inverterType = val("inverterType").trim();
    if (inverterType === "") fe.add("inverterType", "Vui lòng nhập loại biến tần.");
    if (powerKw >= MIN_POWER_KW && phase !== "" && inverterType !== "") {
      d.specs = { powerKw, phase, inverterType };
      const names = compose(inverterType, brand, powerKw, code);
      d.nameVi = names.vi;
      d.nameEn = names.en;
      if (d.shortDescVi === "") [d.shortDescVi, d.shortDescEn] = autoShortDesc(inverterType, phase, powerKw);
    }
  }

  const imageUrl = val("imageUrl").trim();
  if (needImage && imageUrl === "") fe.add("image", "Vui lòng chọn ảnh thiết bị.");
  const err = fe.err();
  if (err) throw err;
  return { d, categoryId, brandId, imageUrl };
}

// On edit: a short description equal to the one the OLD specs would auto-generate was never typed by the admin,
// so it is rebuilt from the NEW specs (otherwise it keeps showing stale specs). Typed text is left alone.
export function refreshAutoShortDesc(d: DeviceInput, cur: Device): void {
  if (d.shortDescVi === "" || d.shortDescEn !== "") return;
  let old = "";
  if (cur.specs) old = autoShortDesc(cur.specs.inverterType, cur.specs.phase, cur.specs.powerKw)[0];
  else if (cur.batterySpecs) old = batteryShortDesc(cur.batterySpecs.batteryType, cur.batterySpecs.capacityKwh, cur.batterySpecs.voltageV)[0];
  if (old === "" || d.shortDescVi !== old) return;
  if (d.specs) [d.shortDescVi, d.shortDescEn] = autoShortDesc(d.specs.inverterType, d.specs.phase, d.specs.powerKw);
  else if (d.batterySpecs) [d.shortDescVi, d.shortDescEn] = batteryShortDesc(d.batterySpecs.batteryType, d.batterySpecs.capacityKwh, d.batterySpecs.voltageV);
}

// A device that is not in the trash, or null.
export async function activeDevice(id: string): Promise<Device | null> {
  try {
    const r = await query(deviceSelect + " WHERE d.id = $1 AND d.deleted_at IS NULL", [id]);
    return r.rows.length ? mapDevice(r.rows[0]) : null;
  } catch (e) {
    throw fromPG(e);
  }
}

function refGone(err: unknown): unknown {
  const e = err as { code?: unknown; constraint?: unknown } | null;
  if (e && e.code === "23503") {
    const field: Record<string, string> = e.constraint === "devices_brand_id_fkey" ? { brand: NO_BRAND } : { category: NO_CATEGORY };
    return fail("VALIDATION_FAILED", VALIDATION_MSG).withFields(field);
  }
  return fromPG(err);
}

async function inTx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  await hooks.beforeWrite?.();
  return withTx(fn);
}

// Inserts the device (and optional inverter_specs / battery_specs) in one transaction and returns it.
export async function insertDevice(
  d: DeviceInput, en: string[], enStatus: string, imgSrc: string, categoryId: string, brandId: string, createdBy: string,
): Promise<Device> {
  const id = await inTx(async (c) => {
    let id: string;
    try {
      const r = await c.query(
        `INSERT INTO devices
		(name_vi, name_en, cost_price, short_desc_vi, short_desc_en, description_vi, description_en, img_src, category_id, brand_id, created_by, en_status, model_code)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [d.nameVi, en[0], d.cost, d.shortDescVi, en[1], d.descriptionVi, en[2], imgSrc, categoryId, brandId, createdBy, enStatus, d.modelCode],
      );
      id = r.rows[0].id;
    } catch (e) {
      throw refGone(e);
    }
    if (d.specs) {
      await c.query("INSERT INTO inverter_specs (device_id, power_kw, phase, inverter_type) VALUES ($1,$2,$3,$4)", [
        id, d.specs.powerKw, d.specs.phase, d.specs.inverterType,
      ]);
    }
    if (d.batterySpecs) {
      await c.query("INSERT INTO battery_specs (device_id, capacity_kwh, voltage_v, battery_type, dod_percent) VALUES ($1,$2,$3,$4,$5)", [
        id, d.batterySpecs.capacityKwh, d.batterySpecs.voltageV, d.batterySpecs.batteryType, d.batterySpecs.dodPercent,
      ]);
    }
    return id;
  }).catch((e) => {
    throw fromPG(e);
  });
  return (await getDeviceAny(id))!;
}

// Replaces the editable fields of a live device (and its inverter_specs) in one transaction;
// img_src changes only when imgSrc is non-empty. Returns the device and its previous image URL,
// or null when the id is absent or trashed.
export async function replaceDevice(
  id: string, d: DeviceInput, en: string[], enStatus: string, imgSrc: string, categoryId: string, brandId: string,
): Promise<{ device: Device; oldImg: string } | null> {
  const oldImg = await inTx(async (c) => {
    // Leaving a spec'd category: drop the specs BEFORE changing category_id so the GT003 triggers allow it.
    if (!d.specs) await c.query("DELETE FROM inverter_specs WHERE device_id = $1", [id]);
    if (!d.batterySpecs) await c.query("DELETE FROM battery_specs WHERE device_id = $1", [id]);
    let old: string;
    try {
      const r = await c.query(
        `UPDATE devices d SET name_vi=$2, name_en=$3, cost_price=$4, short_desc_vi=$5, short_desc_en=$6,
		description_vi=$7, description_en=$8, img_src=COALESCE(NULLIF($9,''), d.img_src), category_id=$10, brand_id=$11, en_status=$12, model_code=$13, updated_at=now()
		FROM (SELECT id, img_src FROM devices WHERE id=$1 AND deleted_at IS NULL FOR UPDATE) old
		WHERE d.id = old.id RETURNING old.img_src`,
        [id, d.nameVi, en[0], d.cost, d.shortDescVi, en[1], d.descriptionVi, en[2], imgSrc, categoryId, brandId, enStatus, d.modelCode],
      );
      if (r.rows.length === 0) return null;
      old = r.rows[0].img_src;
    } catch (e) {
      throw refGone(e);
    }
    if (d.specs) {
      await c.query(
        `INSERT INTO inverter_specs (device_id, power_kw, phase, inverter_type) VALUES ($1,$2,$3,$4)
		ON CONFLICT (device_id) DO UPDATE
		SET power_kw = EXCLUDED.power_kw, phase = EXCLUDED.phase, inverter_type = EXCLUDED.inverter_type`,
        [id, d.specs.powerKw, d.specs.phase, d.specs.inverterType],
      );
    }
    if (d.batterySpecs) {
      await c.query(
        `INSERT INTO battery_specs (device_id, capacity_kwh, voltage_v, battery_type, dod_percent) VALUES ($1,$2,$3,$4,$5)
		ON CONFLICT (device_id) DO UPDATE
		SET capacity_kwh = EXCLUDED.capacity_kwh, voltage_v = EXCLUDED.voltage_v, battery_type = EXCLUDED.battery_type, dod_percent = EXCLUDED.dod_percent`,
        [id, d.batterySpecs.capacityKwh, d.batterySpecs.voltageV, d.batterySpecs.batteryType, d.batterySpecs.dodPercent],
      );
    }
    return old;
  }).catch((e) => {
    throw fromPG(e);
  });
  if (oldImg === null) return null;
  return { device: (await getDeviceAny(id))!, oldImg };
}

// Stores the English texts of a live device; null when absent or trashed.
export async function setTranslation(id: string, en: string[], status: string): Promise<Device | null> {
  let n: number;
  try {
    const r = await query(
      `UPDATE devices SET name_en=$2, short_desc_en=$3, description_en=$4, en_status=$5, updated_at=now()
		WHERE id=$1 AND deleted_at IS NULL`,
      [id, en[0], en[1], en[2], status],
    );
    n = r.rowCount ?? 0;
  } catch (e) {
    throw fromPG(e);
  }
  return n === 0 ? null : getDeviceAny(id);
}
