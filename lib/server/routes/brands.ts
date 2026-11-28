import { requireUser } from "../auth.ts";
import { viewerFor, withCache } from "../cache.ts";
import { createBrand, listBrands } from "../devices/brands.ts";
import { FieldErrors, handle, json } from "../http.ts";
import { badJSON, readJSONObject } from "./categories.ts";

const MAX_BRAND_NAME = 100;

export const list = handle(async (req) => {
  const viewer = await viewerFor(req);
  return withCache(json(200, "Fetch brands successful", await listBrands()), viewer.cacheable);
});

export const create = handle(async (req) => {
  await requireUser(req);
  const b = await readJSONObject(req);
  if (b.name !== undefined && b.name !== null && typeof b.name !== "string") throw badJSON();
  const name = typeof b.name === "string" ? b.name.trim() : "";
  const fe = new FieldErrors();
  if (name === "") fe.add("name", "Vui lòng nhập tên hãng.");
  else if ([...name].length > MAX_BRAND_NAME) fe.add("name", "Tên hãng tối đa 100 ký tự.");
  const err = fe.err();
  if (err) throw err;
  return json(201, "Brand created successfully", await createBrand(name));
});
