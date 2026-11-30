import { query } from "../db.ts";
import { fail } from "../http.ts";
import { fromPG } from "../pgerr.ts";

export type Category = {
  _id: string;
  nameVi: string;
  nameEn: string;
  enStatus: string;
  specType: string;
  markup?: number;
  deviceCount: number;
  createdAt: string;
};
export type TrashCategory = Category & { deletedAt: string; trashedDeviceCount: number };
export type CategoryRow = Category & { markupPercent: number; deletedAt: string | null; allCount: number };

const CAT_SELECT = `SELECT c.id, c.name_vi, c.name_en, c.en_status, COALESCE(c.spec_type, '') AS spec_type, c.markup_percent, c.created_at, c.deleted_at,
	(SELECT count(*) FROM devices d WHERE d.category_id = c.id AND d.deleted_at IS NULL) AS live_count,
	(SELECT count(*) FROM devices d WHERE d.category_id = c.id) AS all_count
	FROM device_categories c`;

function toRow(r: any): CategoryRow {
  return {
    _id: r.id,
    nameVi: r.name_vi,
    nameEn: r.name_en,
    enStatus: r.en_status,
    specType: r.spec_type,
    deviceCount: Number(r.live_count),
    createdAt: r.created_at.toISOString(),
    markupPercent: Number(r.markup_percent),
    deletedAt: r.deleted_at ? r.deleted_at.toISOString() : null,
    allCount: Number(r.all_count),
  };
}

// The public JSON shape: markup (a percent) never leaves the server unless the viewer is an admin.
export function publicCategory(c: CategoryRow, admin: boolean): Category {
  const { markupPercent, deletedAt, allCount, ...rest } = c;
  const out: Category = { ...rest };
  if (admin) out.markup = markupPercent;
  return out;
}

async function run(sql: string, params: unknown[] = []) {
  try {
    return await query(sql, params);
  } catch (e) {
    throw fromPG(e);
  }
}

function nameTaken(err: unknown, nameVi: string): unknown {
  if (err && typeof err === "object" && (err as any).code === "CATEGORY_NAME_TAKEN") {
    return fail("CATEGORY_NAME_TAKEN", `Danh mục "${nameVi}" đã tồn tại.`);
  }
  return err;
}

// A category in any state, or null when the id does not exist.
export async function categoryByID(id: string): Promise<CategoryRow | null> {
  const r = await run(CAT_SELECT + " WHERE c.id = $1", [id]);
  return r.rows.length ? toRow(r.rows[0]) : null;
}

// A live category with its live-device count, or null when absent or trashed.
export async function getActiveCategory(id: string): Promise<CategoryRow | null> {
  const c = await categoryByID(id);
  return c && c.deletedAt === null ? c : null;
}

export async function listCategories(): Promise<CategoryRow[]> {
  const r = await run(CAT_SELECT + " WHERE c.deleted_at IS NULL ORDER BY c.created_at, c.id");
  return r.rows.map(toRow);
}

export async function listTrashCategories(): Promise<CategoryRow[]> {
  const r = await run(CAT_SELECT + " WHERE c.deleted_at IS NOT NULL ORDER BY c.deleted_at DESC, c.id");
  return r.rows.map(toRow);
}

export async function createCategory(
  nameVi: string, nameEn: string, enStatus: string, specType: string, markupPercent: number,
): Promise<CategoryRow | null> {
  let id: string;
  try {
    const r = await run(
      "INSERT INTO device_categories (name_vi, name_en, en_status, spec_type, markup_percent) VALUES ($1,$2,$3,NULLIF($4,''),$5) RETURNING id",
      [nameVi, nameEn, enStatus, specType, markupPercent],
    );
    id = r.rows[0].id;
  } catch (e) {
    throw nameTaken(e, nameVi);
  }
  return getActiveCategory(id);
}

// Null when the id is absent or trashed.
export async function updateCategory(
  id: string, nameVi: string, nameEn: string, enStatus: string, specType: string, markupPercent: number,
): Promise<CategoryRow | null> {
  let rows: number;
  try {
    const r = await run(
      "UPDATE device_categories SET name_vi=$2, name_en=$3, en_status=$4, spec_type=NULLIF($5,''), markup_percent=$6, updated_at=now() WHERE id=$1 AND deleted_at IS NULL",
      [id, nameVi, nameEn, enStatus, specType, markupPercent],
    );
    rows = r.rowCount ?? 0;
  } catch (e) {
    throw nameTaken(e, nameVi);
  }
  return rows === 0 ? null : getActiveCategory(id);
}

// Moves a live category to the trash; false when it was absent or already trashed.
// The database trigger refuses (CATEGORY_HAS_DEVICES) while live devices remain.
export async function softDeleteCategory(id: string, userId: string): Promise<boolean> {
  const r = await run(
    "UPDATE device_categories SET deleted_at = now(), deleted_by = $2, updated_at = now() WHERE id = $1 AND deleted_at IS NULL",
    [id, userId],
  );
  return (r.rowCount ?? 0) > 0;
}

export async function restoreCategory(id: string): Promise<boolean> {
  const r = await run(
    "UPDATE device_categories SET deleted_at = NULL, deleted_by = NULL, updated_at = now() WHERE id = $1 AND deleted_at IS NOT NULL",
    [id],
  );
  return (r.rowCount ?? 0) > 0;
}

// The foreign key refuses while any device still points at the category.
export async function purgeCategory(id: string): Promise<boolean> {
  const r = await run("DELETE FROM device_categories WHERE id = $1 AND deleted_at IS NOT NULL", [id]);
  return (r.rowCount ?? 0) > 0;
}

export async function activeDeviceCount(categoryId: string): Promise<number> {
  const r = await run("SELECT count(*)::int AS n FROM devices WHERE category_id = $1 AND deleted_at IS NULL", [categoryId]);
  return r.rows[0].n;
}

export async function trashedDeviceCount(categoryId: string): Promise<number> {
  const r = await run("SELECT count(*)::int AS n FROM devices WHERE category_id = $1 AND deleted_at IS NOT NULL", [categoryId]);
  return r.rows[0].n;
}

export function categoryNotFound() {
  return fail("CATEGORY_NOT_FOUND", "Không tìm thấy danh mục (có thể đã bị xoá).");
}

export function notInTrash() {
  return fail("NOT_IN_TRASH", "Mục này không nằm trong thùng rác.");
}

export function hasDevices(name: string, n: number) {
  return fail("CATEGORY_HAS_DEVICES", `Danh mục "${name}" còn ${n} thiết bị. Hãy chuyển hoặc xoá các thiết bị đó trước.`)
    .withDetails({ deviceCount: n });
}
