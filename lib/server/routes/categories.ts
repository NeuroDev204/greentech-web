import { requireUser } from "../auth.ts";
import { viewerFor, withCache } from "../cache.ts";
import {
  activeDeviceCount, categoryByID, categoryNotFound, createCategory, getActiveCategory, hasDevices, listCategories,
  listTrashCategories, notInTrash, publicCategory, purgeCategory, restoreCategory, softDeleteCategory,
  trashedDeviceCount, updateCategory, type CategoryRow,
} from "../devices/categoryStore.ts";
import { enStatus, translateFields, translationWarnings } from "../devices/translation.ts";
import { FieldErrors, fail, handle, json, parseUUID } from "../http.ts";

const MAX_JSON_BODY = 16 << 10;
const MAX_CATEGORY_NAME = 100;
const MAX_MARKUP_PERCENT = 1000;

type CategoryInput = { nameVi: string; specType: string | null; markup: number | null };

export const badJSON = () => fail("INVALID_JSON", "Dữ liệu gửi lên không đúng định dạng JSON.");

// Reads a JSON object body (max 16 KB). Wrong-typed fields are rejected like Go's decoder does.
export async function readJSONObject(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_JSON_BODY) throw badJSON();
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw badJSON();
  }
  if (v === null) return {};
  if (typeof v !== "object" || Array.isArray(v)) throw badJSON();
  return v as Record<string, unknown>;
}

async function readCategoryBody(req: Request): Promise<CategoryInput> {
  const b = await readJSONObject(req);
  const opt = (k: string, type: "string" | "number"): any => {
    const x = b[k];
    if (x === undefined || x === null) return null;
    if (typeof x !== type || (type === "number" && !Number.isFinite(x))) throw badJSON();
    return x;
  };
  const nameRaw: string | null = opt("nameVi", "string");
  const stRaw: string | null = opt("specType", "string");
  const markup: number | null = opt("markup", "number");

  const vi = (nameRaw ?? "").trim();
  const fe = new FieldErrors();
  if (vi === "") fe.add("nameVi", "Vui lòng nhập tên danh mục.");
  else if ([...vi].length > MAX_CATEGORY_NAME) fe.add("nameVi", "Tên danh mục tối đa 100 ký tự.");
  let specType: string | null = null;
  if (stRaw !== null) {
    specType = stRaw.trim();
    if (specType !== "" && specType !== "inverter" && specType !== "battery") fe.add("specType", "Loại thông số không hợp lệ.");
  }
  if (markup !== null && (markup < 0 || markup > MAX_MARKUP_PERCENT || Math.abs(markup * 100 - Math.round(markup * 100)) > 1e-9)) {
    fe.add("markup", "Phần trăm cộng thêm phải từ 0 đến 1000, tối đa 2 chữ số thập phân.");
  }
  const err = fe.err();
  if (err) throw err;
  return { nameVi: vi, specType, markup };
}

const adminCat = (c: CategoryRow) => publicCategory(c, true);

export const list = handle(async (req) => {
  const viewer = await viewerFor(req);
  const items = (await listCategories()).map((c) => publicCategory(c, viewer.admin !== null));
  return withCache(json(200, "Fetch categories successful", items), viewer.cacheable);
});

export const create = handle(async (req) => {
  await requireUser(req);
  const in_ = await readCategoryBody(req);
  const { en, failed } = await translateFields([in_.nameVi]);
  const c = await createCategory(in_.nameVi, en[0], enStatus([in_.nameVi], en), in_.specType ?? "", in_.markup ?? 20);
  if (!c) throw categoryNotFound();
  return json(201, "Category created successfully", adminCat(c), translationWarnings(failed));
});

export const update = handle(async (req, ctx) => {
  await requireUser(req);
  const id = parseUUID((await ctx.params).id);
  const in_ = await readCategoryBody(req);
  const cur = await getActiveCategory(id);
  if (!cur) throw categoryNotFound();
  let en = cur.nameEn, status: string = cur.enStatus, failed = false;
  if (in_.nameVi !== cur.nameVi || (cur.enStatus === "failed" && cur.nameEn.trim() === "")) {
    const t = await translateFields([in_.nameVi]);
    en = t.en[0];
    failed = t.failed;
    status = enStatus([in_.nameVi], t.en);
  }
  const c = await updateCategory(id, in_.nameVi, en, status, in_.specType ?? cur.specType, in_.markup ?? cur.markupPercent);
  if (!c) throw categoryNotFound();
  return json(200, "Category updated successfully", adminCat(c), translationWarnings(failed));
});

// Retries the English translation of a live category.
export const translate = handle(async (req, ctx) => {
  await requireUser(req);
  const id = parseUUID((await ctx.params).id);
  const cur = await getActiveCategory(id);
  if (!cur) throw categoryNotFound();
  const { en, failed } = await translateFields([cur.nameVi]);
  const c = await updateCategory(id, cur.nameVi, en[0], enStatus([cur.nameVi], en), cur.specType, cur.markupPercent);
  if (!c) throw categoryNotFound();
  return json(200, "Category translated", adminCat(c), translationWarnings(failed));
});

// Moves a category to the trash (soft delete).
export const remove = handle(async (req, ctx) => {
  const user = await requireUser(req);
  const id = parseUUID((await ctx.params).id);
  const cur = await getActiveCategory(id);
  if (!cur) throw categoryNotFound();
  if (cur.deviceCount > 0) throw hasDevices(cur.nameVi, cur.deviceCount);
  let found: boolean;
  try {
    found = await softDeleteCategory(id, user.id);
  } catch (e: any) {
    if (e?.code === "CATEGORY_HAS_DEVICES") throw hasDevices(cur.nameVi, await activeDeviceCount(id)); // added concurrently
    throw e;
  }
  if (!found) throw categoryNotFound();
  return json(200, "Category moved to trash", null);
});

export const trash = handle(async (req) => {
  await requireUser(req);
  const items = (await listTrashCategories()).map((c) => ({
    ...adminCat(c),
    deletedAt: c.deletedAt as string,
    trashedDeviceCount: c.allCount,
  }));
  return json(200, "Fetch trashed categories successful", items);
});

export const restore = handle(async (req, ctx) => {
  await requireUser(req);
  const id = parseUUID((await ctx.params).id);
  const cur = await categoryByID(id);
  if (!cur) throw categoryNotFound();
  if (cur.deletedAt === null) throw notInTrash();
  try {
    await restoreCategory(id);
  } catch (e: any) {
    if (e?.code === "CATEGORY_NAME_TAKEN") {
      throw fail("CATEGORY_NAME_TAKEN", `Đã có danh mục đang dùng tên "${cur.nameVi}". Đổi tên danh mục đó trước khi khôi phục.`);
    }
    throw e;
  }
  const restored = await getActiveCategory(id);
  if (!restored) throw categoryNotFound();
  return json(200, "Category restored", adminCat(restored));
});

export const purge = handle(async (req, ctx) => {
  await requireUser(req);
  const id = parseUUID((await ctx.params).id);
  const cur = await categoryByID(id);
  if (!cur) throw categoryNotFound();
  if (cur.deletedAt === null) throw notInTrash();
  const n = await trashedDeviceCount(id);
  if (n > 0) {
    throw fail("CATEGORY_HAS_TRASHED_DEVICES",
      `Thùng rác còn ${n} thiết bị thuộc danh mục này. Xoá vĩnh viễn các thiết bị đó trước.`).withDetails({ deviceCount: n });
  }
  await purgeCategory(id);
  return json(200, "Category permanently deleted", null);
});
