import { requireUser } from "../auth.ts";
import { apply } from "../catalogimport/apply.ts";
import type { Report } from "../catalogimport/apply.ts";
import { MAX_FILE_BYTES, parse } from "../catalogimport/parse.ts";
import { getPool } from "../db.ts";
import { AppError, fail, handle, json } from "../http.ts";

const TOO_LARGE = "Tệp vượt quá dung lượng tối đa 4 MB.";
const PICK_FILE = "Vui lòng chọn tệp Excel (.xlsx).";

async function readUpload(req: Request): Promise<Buffer> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_FILE_BYTES + (1 << 20)) throw fail("FILE_TOO_LARGE", TOO_LARGE);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw fail("BAD_REQUEST", "Không đọc được dữ liệu tải lên.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw fail("VALIDATION_FAILED", PICK_FILE).withFields({ file: PICK_FILE });
  if (!file.name.toLowerCase().endsWith(".xlsx")) throw fail("FILE_TYPE_NOT_ALLOWED", "Chỉ hỗ trợ tệp Excel định dạng .xlsx.");
  if (file.size > MAX_FILE_BYTES) throw fail("FILE_TOO_LARGE", TOO_LARGE);
  return Buffer.from(await file.arrayBuffer());
}

// Parses and applies the upload in one transaction. Preview always rolls back; commit commits only when there are no errors.
async function run(req: Request, commit: boolean): Promise<Report> {
  const user = await requireUser(req);
  const buf = await readUpload(req);
  const { rows, errors: parseErrs, totalRows } = await parse(buf);

  const client = await getPool().connect();
  let broken: Error | undefined; // released with the error so a broken connection is destroyed
  try {
    await client.query("BEGIN");
    const rep = await apply(client, rows, user.id);
    rep.totalRows = totalRows;
    if (parseErrs.length > 0) rep.errors = [...parseErrs, ...rep.errors].sort((a, b) => a.line - b.line);
    if (!commit) {
      await client.query("ROLLBACK");
      return rep;
    }
    if (rep.errors.length > 0) {
      await client.query("ROLLBACK");
      throw fail("VALIDATION_FAILED", "Tệp có lỗi dữ liệu, không có thay đổi nào được lưu.").withDetails({ report: rep });
    }
    await client.query("COMMIT");
    return rep;
  } catch (err) {
    if (!(err instanceof AppError)) broken = err instanceof Error ? err : new Error(String(err));
    try {
      await client.query("ROLLBACK"); // no-op when already rolled back
    } catch (rollbackErr) {
      // the original error is the one worth reporting
      broken = rollbackErr instanceof Error ? rollbackErr : new Error(String(rollbackErr));
    }
    throw err;
  } finally {
    client.release(broken);
  }
}

export const preview = handle(async (req) => json(200, "Import preview ready", await run(req, false)));

export const commit = handle(async (req) => json(200, "Import committed successfully", await run(req, true)));
