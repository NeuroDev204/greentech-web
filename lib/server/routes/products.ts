import { requireUser } from "../auth.ts";
import { withCache } from "../cache.ts";
import { errStatus, fail, handle, json, parseUUID } from "../http.ts";
import { deleteByUrl, verifyUploaded } from "../media.ts";
import { createProduct, deleteProduct, listProducts, productImageInUse } from "../products.ts";

const MAX_GALLERY = 5;

// Accepts an array of strings, or a comma-separated string; blanks are dropped.
function splitTags(v: unknown): string[] {
  const parts = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  return parts.filter((t): t is string => typeof t === "string").map((t) => t.trim()).filter((t) => t !== "");
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

async function readBody(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw fail("INVALID_JSON", "Dữ liệu gửi lên không phải JSON hợp lệ.");
  }
  return body as Record<string, unknown>;
}

// Best effort: removes uploaded objects no row references.
async function discard(urls: string[]): Promise<void> {
  for (const url of urls) {
    try {
      if (!(await productImageInUse(url))) await deleteByUrl(url);
    } catch (e) {
      console.error("discard product image:", e);
    }
  }
}

export const list = handle(async () => withCache(json(200, "Fetch products successful", await listProducts()), true));

export const create = handle(async (req) => {
  const user = await requireUser(req);
  const b = await readBody(req);
  const p = {
    abbr: str(b.abbr),
    nameVi: str(b.nameVi),
    nameEn: str(b.nameEn),
    descriptionVi: str(b.descriptionVi),
    descriptionEn: str(b.descriptionEn),
    badge: str(b.badge),
    category: typeof b.category === "string" ? b.category : "",
    featured: b.featured === true || b.featured === "true",
    tags: splitTags(b.tags),
    imgSrc: str(b.imgSrc),
    gallery: [] as string[],
  };
  for (const name of ["abbr", "nameVi", "nameEn", "descriptionVi", "descriptionEn"] as const) {
    if (p[name] === "") throw errStatus(400, name + " is required");
  }
  if (p.category !== "removal" && p.category !== "coating") throw errStatus(400, "category must be removal or coating");
  if (p.imgSrc === "") throw errStatus(400, "Image is required");
  if (b.gallery !== undefined && b.gallery !== null) {
    if (!Array.isArray(b.gallery) || !b.gallery.every((u) => typeof u === "string")) {
      throw errStatus(400, "gallery must be a list of image URLs");
    }
    p.gallery = b.gallery.map((u: string) => u.trim()).filter((u: string) => u !== "");
  }
  if (p.gallery.length > MAX_GALLERY) throw errStatus(400, "Gallery allows at most 5 images");

  const urls = [...new Set([p.imgSrc, ...p.gallery])];
  for (const url of urls) await verifyUploaded(url, "products");
  try {
    return json(201, "Product created successfully", await createProduct(p, user.id));
  } catch (e) {
    await discard(urls);
    throw e;
  }
});

export const remove = handle(async (req, ctx) => {
  await requireUser(req);
  const id = parseUUID((await ctx.params).id);
  if (!(await deleteProduct(id))) throw errStatus(404, "Product not found");
  return json(200, "Product deleted successfully", null);
});
