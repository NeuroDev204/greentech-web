import { requireUser } from "../auth.ts";
import { activeDevice, deviceNotFound, insertDevice, parseDeviceForm, refreshAutoShortDesc, replaceDevice, setTranslation } from "../devices/write.ts";
import { discardImage } from "../devices/media.ts";
import { toJson, type Device } from "../devices/store.ts";
import { enStatus, translateFields, translationWarnings } from "../devices/translation.ts";
import { fail, handle, json, parseUUID } from "../http.ts";
import { verifyUploaded } from "../media.ts";

const viTexts = (d: { nameVi: string; shortDescVi: string; descriptionVi: string }) => [d.nameVi, d.shortDescVi, d.descriptionVi];
// Composed names (inverter or battery) are already in English; so is an automatically filled short description.
const composedName = (d: { specs: unknown; batterySpecs: unknown }) => d.specs !== null || d.batterySpecs !== null;
const enTexts = (d: Device) => [d.nameEn, d.shortDescEn, d.descriptionEn];

// multipart/form-data or application/x-www-form-urlencoded; anything else is a bad request.
async function readForm(req: Request): Promise<FormData> {
  try {
    return await req.formData();
  } catch {
    throw fail("BAD_REQUEST", "Dữ liệu biểu mẫu không hợp lệ.");
  }
}

export const createDevice = handle(async (req) => {
  const user = await requireUser(req);
  const { d, categoryId, brandId, imageUrl } = await parseDeviceForm(await readForm(req), true);
  await verifyUploaded(imageUrl, "devices");
  try {
    const vi = viTexts(d);
    if (composedName(d)) vi[0] = "";
    if (d.shortDescEn) vi[1] = "";
    const { en, failed } = await translateFields(vi);
    if (composedName(d)) en[0] = d.nameEn;
    if (d.shortDescEn) en[1] = d.shortDescEn;
    const created = await insertDevice(d, en, enStatus(vi, en), imageUrl, categoryId, brandId, user.id);
    return json(201, "Device created successfully", toJson(created, true), translationWarnings(failed));
  } catch (e) {
    await discardImage(imageUrl);
    throw e;
  }
});

export const updateDevice = handle(async (req, ctx) => {
  await requireUser(req);
  const id = parseUUID((await ctx.params).id);
  const { d, categoryId, brandId, imageUrl } = await parseDeviceForm(await readForm(req), false);
  const cur = await activeDevice(id);
  if (!cur) throw deviceNotFound();
  refreshAutoShortDesc(d, cur);

  // Re-sending the current image keeps it; anything else must be a fresh upload of ours.
  const newImg = imageUrl === cur.imgSrc ? "" : imageUrl;
  if (newImg !== "") await verifyUploaded(newImg, "devices");
  try {
    // Translate only what changed (or what has no English yet); everything else keeps its stored English.
    const vi = viTexts(d);
    const curVi = viTexts(cur);
    const curEn = enTexts(cur);
    if (composedName(d)) vi[0] = "";
    if (d.shortDescEn) vi[1] = "";
    const en = vi.map(() => "");
    const idx: number[] = [];
    vi.forEach((v, i) => {
      if (v.trim() === "") return;
      if (v !== curVi[i] || curEn[i].trim() === "") idx.push(i);
      else en[i] = curEn[i];
    });
    let failed = false;
    if (idx.length > 0) {
      const t = await translateFields(idx.map((i) => vi[i]));
      failed = t.failed;
      idx.forEach((i, j) => (en[i] = t.en[j]));
    }
    if (composedName(d)) en[0] = d.nameEn;
    if (d.shortDescEn) en[1] = d.shortDescEn;

    const res = await replaceDevice(id, d, en, enStatus(vi, en), newImg, categoryId, brandId);
    if (!res) throw deviceNotFound();
    if (newImg !== "" && res.oldImg !== newImg) await discardImage(res.oldImg);
    return json(200, "Device updated successfully", toJson(res.device, true), translationWarnings(failed));
  } catch (e) {
    await discardImage(newImg);
    throw e;
  }
});

// Retries the English translation of a live device; it never erases English it already has.
export const translateDevice = handle(async (req, ctx) => {
  await requireUser(req);
  const id = parseUUID((await ctx.params).id);
  const cur = await activeDevice(id);
  if (!cur) throw deviceNotFound();
  const vi = viTexts(cur);
  const curEn = enTexts(cur);
  if (composedName(cur)) vi[0] = ""; // composed name: never re-translated
  const { en, failed } = await translateFields(vi);
  if (composedName(cur)) en[0] = cur.nameEn;
  en.forEach((e, i) => {
    if (vi[i].trim() !== "" && e.trim() === "") en[i] = curEn[i];
  });
  const updated = await setTranslation(id, en, enStatus(vi, en));
  if (!updated) throw deviceNotFound();
  return json(200, "Device translated", toJson(updated, true), translationWarnings(failed));
});
