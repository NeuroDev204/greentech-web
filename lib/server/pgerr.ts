import { AppError, fail } from "./http.ts";

const TIMEOUT_MSG = "Cơ sở dữ liệu phản hồi quá chậm, vui lòng thử lại.";
const VALIDATION_MSG = "Dữ liệu chưa hợp lệ, vui lòng kiểm tra các ô được đánh dấu.";

// node-postgres client-side timeouts and dropped connections.
const TIMEOUT_MESSAGES = new Set([
  "Query read timeout",
  "timeout exceeded when trying to connect",
  "Connection terminated unexpectedly",
  "Connection terminated due to connection timeout",
]);
// Socket-level failures, plus Postgres admin shutdown (57P01-03); 08xxx (connection exceptions) is matched by prefix.
const NETWORK_CODES = new Set(["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "57P01", "57P02", "57P03"]);

type PgLike = { code?: unknown; constraint?: unknown; message?: unknown };

// Maps database errors to AppErrors; anything unrecognised is returned unchanged.
export function fromPG(err: unknown): unknown {
  if (err == null || err instanceof AppError || typeof err !== "object") return err;
  const e = err as PgLike;
  // node-postgres client-side query_timeout
  if (typeof e.message === "string" && TIMEOUT_MESSAGES.has(e.message)) return fail("DB_TIMEOUT", TIMEOUT_MSG);
  if (typeof e.code === "string" && (NETWORK_CODES.has(e.code) || e.code.startsWith("08"))) {
    return fail("DB_TIMEOUT", TIMEOUT_MSG);
  }
  switch (e.code) {
    case "GT001":
      return fail("CATEGORY_DELETED", "Danh mục đã bị xoá, không thể dùng cho thiết bị.");
    case "GT002":
      return fail("CATEGORY_HAS_DEVICES", "Danh mục còn thiết bị, không thể xoá.");
    case "GT003":
      return fail("VALIDATION_FAILED", VALIDATION_MSG).withFields({
        category: "Thông số biến tần chỉ dùng cho danh mục biến tần.",
      });
    case "23505":
      switch (e.constraint) {
        case "device_categories_name_active_uidx":
          return fail("CATEGORY_NAME_TAKEN", "Tên danh mục đã tồn tại.");
        case "devices_brand_name_uidx":
          return fail("CONFLICT", "Sản phẩm cùng hãng và tên đã tồn tại (kể cả trong thùng rác).");
        case "brands_name_uidx":
          return fail("CONFLICT", "Hãng này đã tồn tại.");
      }
      return fail("CONFLICT", "Dữ liệu bị trùng với một mục đã có.");
    case "23503":
      return fail("CONFLICT", "Dữ liệu đang được tham chiếu, không thể thực hiện.");
    case "57014":
      return fail("DB_TIMEOUT", TIMEOUT_MSG);
  }
  return err;
}
