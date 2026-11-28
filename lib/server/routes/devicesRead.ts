import { viewerFor, withCache } from "../cache.ts";
import { DEFAULT_PAGE_SIZE, getDevice, listDevices, parseListParams } from "../devices/list.ts";
import { toJson } from "../devices/store.ts";
import { fail, handle, json, parseUUID } from "../http.ts";

export const list = handle(async (req) => {
  const p = parseListParams(new URL(req.url).searchParams, DEFAULT_PAGE_SIZE);
  const viewer = await viewerFor(req);
  const admin = viewer.admin !== null;
  const page = await listDevices(p);
  return withCache(json(200, "Fetch devices successful", { ...page, items: page.items.map((d) => toJson(d, admin)) }), viewer.cacheable);
});

export const get = handle(async (req, ctx) => {
  const id = parseUUID((await ctx.params).id);
  const viewer = await viewerFor(req);
  const d = await getDevice(id);
  if (!d) throw fail("DEVICE_NOT_FOUND", "Không tìm thấy thiết bị (có thể đã bị xoá).");
  return withCache(json(200, "Fetch device successful", toJson(d, viewer.admin !== null)), viewer.cacheable);
});
