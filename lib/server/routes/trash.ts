import { requireUser } from "../auth.ts";
import { notInTrash } from "../devices/categoryStore.ts";
import { parseListParams } from "../devices/list.ts";
import { discardImage } from "../devices/media.ts";
import { toJson } from "../devices/store.ts";
import {
  DEFAULT_TRASH_PAGE_SIZE, categoryDeletedErr, listTrashDevices, purgeDevice, restoreDevice, softDeleteDevice, trashed,
} from "../devices/trash.ts";
import { activeDevice, deviceNotFound } from "../devices/write.ts";
import { handle, json, parseUUID } from "../http.ts";

// Moves a device to the trash (soft delete); its image is kept until it is purged.
export const removeDevice = handle(async (req, ctx) => {
  const user = await requireUser(req);
  const id = parseUUID((await ctx.params).id);
  if (!(await softDeleteDevice(id, user.id))) throw deviceNotFound();
  return json(200, "Device moved to trash", null);
});

export const listTrash = handle(async (req) => {
  await requireUser(req);
  const p = parseListParams(new URL(req.url).searchParams, DEFAULT_TRASH_PAGE_SIZE);
  const page = await listTrashDevices(p);
  const items = page.items.map(({ deletedAt, categoryDeleted, ...d }) => ({ ...toJson(d, true), deletedAt, categoryDeleted }));
  return json(200, "Fetch trashed devices successful", { ...page, items });
});

export const restoreFromTrash = handle(async (req, ctx) => {
  await requireUser(req);
  const id = parseUUID((await ctx.params).id);
  const cur = await trashed(id);
  if (!cur) throw deviceNotFound();
  if (!cur.inTrash) throw notInTrash();
  if (cur.device.categoryDeleted) throw categoryDeletedErr(cur.device);
  try {
    await restoreDevice(id);
  } catch (e: any) {
    if (e?.code === "CATEGORY_DELETED") throw categoryDeletedErr(cur.device); // category trashed concurrently
    throw e;
  }
  const restored = await activeDevice(id);
  if (!restored) throw deviceNotFound();
  return json(200, "Device restored", toJson(restored, true));
});

export const purge = handle(async (req, ctx) => {
  await requireUser(req);
  const id = parseUUID((await ctx.params).id);
  const cur = await trashed(id);
  if (!cur) throw deviceNotFound();
  if (!cur.inTrash) throw notInTrash();
  const img = await purgeDevice(id);
  if (img === null) throw deviceNotFound();
  await discardImage(img);
  return json(200, "Device permanently deleted", null);
});
