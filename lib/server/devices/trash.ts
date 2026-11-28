import { query } from "../db.ts";
import { fail } from "../http.ts";
import { fromPG } from "../pgerr.ts";
import { escapeLike, searchCond, type ListParams } from "./list.ts";
import { deviceCols, deviceFrom, mapDevice, type Device } from "./store.ts";

export const DEFAULT_TRASH_PAGE_SIZE = 20;

// A soft-deleted device; categoryDeleted tells the UI it cannot be restored yet.
export type TrashDevice = Device & { deletedAt: string; categoryDeleted: boolean };

export type TrashPage = { items: TrashDevice[]; page: number; pageSize: number; total: number; totalPages: number };

const trashSelect = "SELECT " + deviceCols + ", d.deleted_at, (c.deleted_at IS NOT NULL) AS category_deleted" + deviceFrom;

function mapTrash(r: any): TrashDevice {
  return { ...mapDevice(r), deletedAt: r.deleted_at ? r.deleted_at.toISOString() : "", categoryDeleted: r.category_deleted === true };
}

async function run(sql: string, params: unknown[]) {
  try {
    return await query(sql, params);
  } catch (e) {
    throw fromPG(e);
  }
}

// A device in any state and whether it is in the trash; null when the id does not exist.
export async function trashed(id: string): Promise<{ device: TrashDevice; inTrash: boolean } | null> {
  const r = await run(trashSelect + " WHERE d.id = $1", [id]);
  if (r.rows.length === 0) return null;
  return { device: mapTrash(r.rows[0]), inTrash: r.rows[0].deleted_at !== null };
}

// Moves a live device to the trash; false when it was absent or already trashed.
export async function softDeleteDevice(id: string, userId: string): Promise<boolean> {
  const r = await run("UPDATE devices SET deleted_at = now(), deleted_by = $2, updated_at = now() WHERE id = $1 AND deleted_at IS NULL", [id, userId]);
  return (r.rowCount ?? 0) > 0;
}

// Brings a trashed device back; the database refuses (CATEGORY_DELETED) while its category is trashed.
export async function restoreDevice(id: string): Promise<boolean> {
  const r = await run("UPDATE devices SET deleted_at = NULL, deleted_by = NULL, updated_at = now() WHERE id = $1 AND deleted_at IS NOT NULL", [id]);
  return (r.rowCount ?? 0) > 0;
}

// Permanently deletes a trashed device; returns its image URL, or null when it was absent or live.
export async function purgeDevice(id: string): Promise<string | null> {
  const r = await run("DELETE FROM devices WHERE id = $1 AND deleted_at IS NOT NULL RETURNING img_src", [id]);
  return r.rows.length ? r.rows[0].img_src : null;
}

// Trashed devices, most recently deleted first; q filters like the public list.
export async function listTrashDevices(p: ListParams): Promise<TrashPage> {
  const args: unknown[] = [];
  let where = "d.deleted_at IS NOT NULL";
  if (p.q !== "") {
    args.push("%" + escapeLike(p.q) + "%");
    where += " AND " + searchCond(1);
  }
  const total = Number((await run("SELECT count(*)" + deviceFrom + " WHERE " + where, args)).rows[0].count);
  args.push(p.pageSize, (p.page - 1) * p.pageSize);
  const n = args.length;
  const rows = (await run(`${trashSelect} WHERE ${where} ORDER BY d.deleted_at DESC, d.id LIMIT $${n - 1} OFFSET $${n}`, args)).rows;
  return {
    items: rows.map(mapTrash),
    page: p.page,
    pageSize: p.pageSize,
    total,
    totalPages: Math.floor((total + p.pageSize - 1) / p.pageSize),
  };
}

// Every image URL any device (trashed included) or product points at.
export async function referencedImageUrls(): Promise<string[]> {
  const r = await run("SELECT img_src FROM devices UNION SELECT img_src FROM products UNION SELECT unnest(gallery) FROM products", []);
  return r.rows.map((x) => x.img_src);
}

export function categoryDeletedErr(td: TrashDevice) {
  return fail("CATEGORY_DELETED", `Danh mục "${td.category?.nameVi ?? ""}" đang trong thùng rác. Hãy khôi phục danh mục trước.`)
    .withDetails({ categoryId: td.category?._id ?? "" });
}
