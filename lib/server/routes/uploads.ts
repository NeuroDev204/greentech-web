import { requireUser } from "../auth.ts";
import { fail, handle, json } from "../http.ts";
import { presignUpload } from "../media.ts";

export const POST = handle(async (req) => {
  await requireUser(req);
  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    throw fail("INVALID_JSON", "Dữ liệu gửi lên không phải JSON hợp lệ.");
  }
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const r = await presignUpload({
    folder: str(body.folder),
    filename: str(body.filename),
    contentType: str(body.contentType),
    size: typeof body.size === "number" ? body.size : 0,
  });
  return json(201, "Upload URL created", { uploadUrl: r.uploadUrl, publicUrl: r.publicUrl });
});
