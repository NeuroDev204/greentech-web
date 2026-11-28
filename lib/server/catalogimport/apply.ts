// Applies validated inverter rows inside the caller's transaction (port of internal/catalogimport/apply.go).
import type pg from "pg";
import { compose, deriveModelCode } from "../naming.ts";
import { colName, normalizeBrandKey } from "./parse.ts";
import type { Row, RowError } from "./parse.ts";

const DEFAULT_INVERTER_MARKUP = 4000000;

export type PriceChange = {
  line: number;
  brand: string;
  name: string;
  oldCostPrice: number | null;
  newCostPrice: number;
  oldSalePrice: number | null;
  newSalePrice: number;
};

export type Report = {
  totalRows: number;
  created: number;
  updated: number;
  unchanged: number;
  missing: number;
  inTrash: number;
  errors: RowError[];
  priceChanges: PriceChange[];
  createdIds?: string[]; // omitted when empty, like the Go JSON
};

type Db = Pick<pg.ClientBase, "query">;

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

// Apply imports validated inverter rows. Preview callers roll the transaction back; commit callers commit it when there are no errors.
export async function apply(db: Db, rows: Row[], userId: string): Promise<Report> {
  const rep: Report = { totalRows: rows.length, created: 0, updated: 0, unchanged: 0, missing: 0, inTrash: 0, errors: [], priceChanges: [] };
  const createdIds: string[] = [];
  const { id: catId } = await ensureInverterCategory(db);
  const createdBy = userId || null;

  const brandCache = new Map<string, { id: string; name: string }>();
  const matchedIds: string[] = [];

  for (const row of rows) {
    const brandKey = normalizeBrandKey(row.brand);
    let brand = brandCache.get(brandKey);
    if (!brand) {
      brand = await ensureBrand(db, row.brand);
      brandCache.set(brandKey, brand);
    }
    const brandId = brand.id;

    // Match on the price-list name; rows imported before names were composed only have it in name_vi.
    const found = await db.query(
      `SELECT d.id, d.cost_price, d.short_desc_vi, d.short_desc_en, d.name_vi, d.name_en, d.model_code, d.source_name, d.deleted_at,
              c.spec_type, c.markup,
              s.power_kw::float8 AS power_kw, s.phase, s.inverter_type
       FROM devices d
       JOIN device_categories c ON c.id = d.category_id
       LEFT JOIN inverter_specs s ON s.device_id = d.id
       WHERE d.brand_id = $1
         AND (lower(d.source_name) = lower($2) OR (d.source_name IS NULL AND lower(d.name_vi) = lower($2)))
       ORDER BY (d.source_name IS NULL), d.id
       LIMIT 1`,
      [brandId, row.name],
    );

    if (found.rows.length === 0) {
      const code = row.hasCode ? row.code : deriveModelCode(brand.name, row.name);
      const { vi: nameVi, en: nameEn } = compose(row.type, brand.name, row.powerKw, code);
      if (await nameTaken(db, brandId, nameVi, null)) {
        rep.errors.push(nameClash(row, nameVi));
        continue;
      }
      const [shortVi, shortEn] = autoShortDesc(row.type, row.phase, row.powerKw);
      const ins = await db.query(
        `INSERT INTO devices
           (name_vi, name_en, model_code, source_name, cost_price, short_desc_vi, short_desc_en, description_vi, description_en, img_src, category_id, brand_id, created_by, en_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, '', '', '', $8, $9, $10, 'ok')
         RETURNING id`,
        [nameVi, nameEn, code, row.name, row.costPrice, shortVi, shortEn, catId, brandId, createdBy],
      );
      const newId: string = ins.rows[0].id;
      await db.query("INSERT INTO inverter_specs (device_id, power_kw, phase, inverter_type) VALUES ($1, $2, $3, $4)", [
        newId, row.powerKw, row.phase, row.type,
      ]);
      rep.created++;
      createdIds.push(newId);
      matchedIds.push(newId);
      continue;
    }

    const d = found.rows[0];
    const devId: string = d.id;
    matchedIds.push(devId);

    if (d.spec_type !== "inverter") {
      rep.errors.push({ line: row.line, column: colName, message: "Sản phẩm đã được chuyển sang danh mục khác." });
      continue;
    }
    if (d.deleted_at) rep.inTrash++;

    const oldCost = num(d.cost_price);
    const oldCode: string = d.model_code;
    const oldPower = num(d.power_kw);
    const oldPhase: string | null = d.phase;
    const oldType: string | null = d.inverter_type;
    const catMarkup = Number(d.markup);

    // The file's "Mã" wins; otherwise keep the stored code (possibly fixed by an admin), deriving one if none yet.
    let code = oldCode;
    if (row.hasCode) code = row.code;
    else if (code === "") code = deriveModelCode(brand.name, row.name);
    const { vi: nameVi, en: nameEn } = compose(row.type, brand.name, row.powerKw, code);

    const costChanged = oldCost === null || oldCost !== row.costPrice;
    const specsChanged =
      oldPower === null || oldPhase === null || oldType === null ||
      Math.round(oldPower * 100) !== Math.round(row.powerKw * 100) ||
      oldPhase !== row.phase || oldType !== row.type;
    const nameChanged = nameVi !== d.name_vi || nameEn !== d.name_en || code !== oldCode || d.source_name === null || d.source_name !== row.name;

    if (!costChanged && !specsChanged && !nameChanged) {
      rep.unchanged++;
      continue;
    }
    if (await nameTaken(db, brandId, nameVi, devId)) {
      rep.errors.push(nameClash(row, nameVi));
      continue;
    }

    const oldShortVi: string = d.short_desc_vi;
    const oldShortEn: string = d.short_desc_en;
    let newShortVi = oldShortVi;
    let newShortEn = oldShortEn;
    if (specsChanged) {
      const [nextVi, nextEn] = autoShortDesc(row.type, row.phase, row.powerKw);
      if (oldPower !== null && oldPhase !== null && oldType !== null) {
        const [oldAutoVi, oldAutoEn] = autoShortDesc(oldType, oldPhase, oldPower);
        if (oldShortVi === oldAutoVi || oldShortVi === "") newShortVi = nextVi;
        if (oldShortEn === oldAutoEn || oldShortEn === "") newShortEn = nextEn;
      } else {
        if (oldShortVi === "") newShortVi = nextVi;
        if (oldShortEn === "") newShortEn = nextEn;
      }
    }

    await db.query(
      `UPDATE devices
       SET cost_price = $2, short_desc_vi = $3, short_desc_en = $4,
           name_vi = $5, name_en = $6, model_code = $7, source_name = $8,
           en_status = CASE WHEN (description_vi <> '' AND description_en = '') OR ($3 <> '' AND $4 = '') THEN 'failed' ELSE 'ok' END,
           updated_at = now()
       WHERE id = $1`,
      [devId, row.costPrice, newShortVi, newShortEn, nameVi, nameEn, code, row.name],
    );
    await db.query(
      `INSERT INTO inverter_specs (device_id, power_kw, phase, inverter_type)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (device_id) DO UPDATE
       SET power_kw = EXCLUDED.power_kw, phase = EXCLUDED.phase, inverter_type = EXCLUDED.inverter_type`,
      [devId, row.powerKw, row.phase, row.type],
    );

    rep.updated++;
    if (costChanged) {
      rep.priceChanges.push({
        line: row.line,
        brand: row.brand,
        name: row.name,
        oldCostPrice: oldCost,
        newCostPrice: row.costPrice,
        oldSalePrice: oldCost === null ? null : oldCost + catMarkup,
        newSalePrice: row.costPrice + catMarkup,
      });
    }
  }

  const missing = await db.query(
    `SELECT count(*)::int AS n
     FROM devices d
     JOIN device_categories c ON c.id = d.category_id
     WHERE c.spec_type = 'inverter' AND d.deleted_at IS NULL
       AND NOT (d.id = ANY($1::uuid[]))`,
    [matchedIds],
  );
  rep.missing = missing.rows[0].n;
  if (createdIds.length > 0) rep.createdIds = createdIds;
  return rep;
}

async function ensureInverterCategory(db: Db): Promise<{ id: string; markup: number }> {
  const sel = await db.query(
    `SELECT id, markup FROM device_categories
     WHERE spec_type = 'inverter' AND deleted_at IS NULL
     ORDER BY created_at, id LIMIT 1`,
  );
  if (sel.rows.length > 0) return { id: sel.rows[0].id, markup: Number(sel.rows[0].markup) };
  const ins = await db.query(
    `INSERT INTO device_categories (name_vi, name_en, en_status, spec_type, markup)
     VALUES ('Biến tần', 'Inverter', 'ok', 'inverter', $1)
     RETURNING id, markup`,
    [DEFAULT_INVERTER_MARKUP],
  );
  return { id: ins.rows[0].id, markup: Number(ins.rows[0].markup) };
}

// Finds a brand ignoring case/accents (creating it if needed) and returns its id and stored name.
async function ensureBrand(db: Db, name: string): Promise<{ id: string; name: string }> {
  const sel = await db.query("SELECT id, name FROM brands WHERE lower(f_unaccent(name)) = lower(f_unaccent($1))", [name]);
  if (sel.rows.length > 0) return { id: sel.rows[0].id, name: sel.rows[0].name };
  const ins = await db.query("INSERT INTO brands (name) VALUES ($1) RETURNING id, name", [name]);
  return { id: ins.rows[0].id, name: ins.rows[0].name };
}

// Whether another device of the brand (trash included) already has this display name.
async function nameTaken(db: Db, brandId: string, nameVi: string, exceptId: string | null): Promise<boolean> {
  const r = await db.query(
    "SELECT EXISTS (SELECT 1 FROM devices WHERE brand_id = $1 AND lower(name_vi) = lower($2) AND ($3::uuid IS NULL OR id <> $3::uuid)) AS taken",
    [brandId, nameVi, exceptId],
  );
  return r.rows[0].taken;
}

function nameClash(row: Row, nameVi: string): RowError {
  return {
    line: row.line,
    column: colName,
    message: `Tên ghép ${JSON.stringify(nameVi)} trùng với một sản phẩm khác của hãng; hãy thêm cột "Mã" để phân biệt.`,
  };
}

const enTypeMap: Record<string, string> = { "hòa lưới": "On-grid", "hoà lưới": "On-grid", hybrid: "Hybrid", "off-grid": "Off-grid" };
const enPhaseMap: Record<string, string> = {
  "1 pha": "1-phase",
  "3 pha": "3-phase",
  "3 pha áp thấp": "3-phase low-voltage",
  "3 pha áp cao": "3-phase high-voltage",
};

export function autoShortDesc(inverterType: string, phase: string, powerKw: number): [string, string] {
  const p = String(powerKw);
  const vi = `${inverterType} · ${phase} · ${p} kW`;
  const enType = enTypeMap[inverterType.toLowerCase()] ?? inverterType;
  const enPhase = enPhaseMap[phase.toLowerCase()] ?? phase;
  return [vi, `${enType} · ${enPhase} · ${p} kW`];
}
