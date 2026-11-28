import type { ApiError } from "./api";

export type Lang = "vi" | "en";

export interface ErrorView {
  title: string;
  body: string;
  action: string;
  code: string;
  requestId?: string;
}

interface Entry {
  viTitle: string;
  viAction: string;
  enTitle: string;
  enBody: string;
  enAction: string;
}

// One row per code the API (or the client) can produce. Vietnamese bodies come from the server message,
// which already names the item and counts; English bodies are fixed text.
const TABLE: Record<string, Entry> = {
  VALIDATION_FAILED: { viTitle: "Dữ liệu chưa hợp lệ", viAction: "Kiểm tra các ô được đánh dấu rồi lưu lại.", enTitle: "Some fields are invalid", enBody: "One or more fields did not pass validation.", enAction: "Fix the highlighted fields and save again." },
  INVALID_QUERY: { viTitle: "Bộ lọc không hợp lệ", viAction: "Đặt lại bộ lọc rồi thử lại.", enTitle: "Invalid filter", enBody: "The search or filter values are not valid.", enAction: "Reset the filters and try again." },
  INVALID_ID: { viTitle: "Mã không hợp lệ", viAction: "Tải lại trang rồi thử lại.", enTitle: "Invalid identifier", enBody: "The item identifier is not valid.", enAction: "Reload the page and try again." },
  INVALID_JSON: { viTitle: "Dữ liệu gửi lên bị lỗi", viAction: "Thử lại; nếu vẫn lỗi hãy báo bộ phận kỹ thuật.", enTitle: "Malformed request", enBody: "The request data could not be read.", enAction: "Try again; if it keeps failing, contact support." },
  BAD_REQUEST: { viTitle: "Yêu cầu không hợp lệ", viAction: "Kiểm tra dữ liệu rồi thử lại.", enTitle: "Invalid request", enBody: "The server rejected the request data.", enAction: "Check the data and try again." },
  UNAUTHORIZED: { viTitle: "Cần đăng nhập", viAction: "Vui lòng đăng nhập rồi thử lại.", enTitle: "Sign-in required", enBody: "You need to sign in to do this.", enAction: "Sign in and try again." },
  SESSION_EXPIRED: { viTitle: "Phiên đăng nhập đã hết hạn", viAction: "Vui lòng đăng nhập lại.", enTitle: "Session expired", enBody: "Your admin session has expired.", enAction: "Please sign in again." },
  NOT_FOUND: { viTitle: "Không tìm thấy", viAction: "Tải lại trang rồi thử lại.", enTitle: "Not found", enBody: "The requested resource does not exist.", enAction: "Reload the page." },
  DEVICE_NOT_FOUND: { viTitle: "Không tìm thấy thiết bị", viAction: "Tải lại danh sách; thiết bị có thể đã bị xoá.", enTitle: "Device not found", enBody: "This device no longer exists or was deleted.", enAction: "Reload the list." },
  CATEGORY_NOT_FOUND: { viTitle: "Không tìm thấy danh mục", viAction: "Tải lại danh sách; danh mục có thể đã bị xoá.", enTitle: "Category not found", enBody: "This category no longer exists or was deleted.", enAction: "Reload the list." },
  CATEGORY_DELETED: { viTitle: "Danh mục đang trong thùng rác", viAction: "Khôi phục danh mục trước, hoặc chọn danh mục khác.", enTitle: "Category is in the trash", enBody: "The category was deleted, so it cannot be used for devices.", enAction: "Restore the category first, or choose another one." },
  CATEGORY_HAS_DEVICES: { viTitle: "Danh mục còn thiết bị", viAction: "Chuyển hoặc xoá các thiết bị trong danh mục rồi thử lại.", enTitle: "Category still has devices", enBody: "A category that still has devices cannot be deleted.", enAction: "Move or delete its devices first." },
  CATEGORY_HAS_TRASHED_DEVICES: { viTitle: "Thùng rác còn thiết bị của danh mục", viAction: "Xoá vĩnh viễn các thiết bị đó trước.", enTitle: "Trashed devices still use this category", enBody: "Devices in the trash still belong to this category.", enAction: "Permanently delete those devices first." },
  CATEGORY_NAME_TAKEN: { viTitle: "Tên danh mục đã tồn tại", viAction: "Dùng tên khác hoặc đổi tên danh mục kia.", enTitle: "Category name already used", enBody: "Another category already uses this name.", enAction: "Choose a different name." },
  NOT_IN_TRASH: { viTitle: "Mục không nằm trong thùng rác", viAction: "Tải lại thùng rác rồi thử lại.", enTitle: "Item is not in the trash", enBody: "This item must be in the trash for this action.", enAction: "Reload the trash and try again." },
  CONFLICT: { viTitle: "Dữ liệu đang xung đột", viAction: "Tải lại trang rồi thử lại.", enTitle: "Conflict", enBody: "The data conflicts with existing records or is still in use.", enAction: "Reload and try again." },
  FILE_TOO_LARGE: { viTitle: "Ảnh quá lớn", viAction: "Chọn ảnh nhỏ hơn 5 MB.", enTitle: "Image too large", enBody: "The image exceeds the 5 MB limit.", enAction: "Choose a smaller image." },
  FILE_TYPE_NOT_ALLOWED: { viTitle: "Định dạng ảnh không được hỗ trợ", viAction: "Chọn ảnh JPG, PNG, WEBP hoặc GIF.", enTitle: "Unsupported image type", enBody: "Only JPG, PNG, WEBP or GIF images are accepted.", enAction: "Choose a supported image." },
  BODY_TOO_LARGE: { viTitle: "Dữ liệu gửi lên quá lớn", viAction: "Chọn ảnh nhỏ hơn rồi thử lại.", enTitle: "Upload too large", enBody: "The upload exceeds the 40 MB request limit.", enAction: "Use a smaller image." },
  MEDIA_UNAVAILABLE: { viTitle: "Kho ảnh tạm thời không hoạt động", viAction: "Thử lại sau ít phút.", enTitle: "Image storage unavailable", enBody: "The image storage service is not responding.", enAction: "Try again in a few minutes." },
  DB_TIMEOUT: { viTitle: "Máy chủ phản hồi chậm", viAction: "Thử lại sau ít phút.", enTitle: "Server is slow", enBody: "The database took too long to respond.", enAction: "Try again shortly." },
  INTERNAL: { viTitle: "Lỗi máy chủ", viAction: "Thử lại; nếu vẫn lỗi hãy gửi mã yêu cầu bên dưới cho bộ phận kỹ thuật.", enTitle: "Server error", enBody: "Something went wrong on the server.", enAction: "Try again; if it persists, send the request id below to support." },
  NETWORK_ERROR: { viTitle: "Không kết nối được máy chủ", viAction: "Kiểm tra kết nối mạng rồi thử lại.", enTitle: "Cannot reach the server", enBody: "The server could not be reached.", enAction: "Check your network connection and try again." },
  TIMEOUT: { viTitle: "Máy chủ không phản hồi", viAction: "Thử lại sau ít phút.", enTitle: "The server did not respond", enBody: "The request took longer than 15 seconds.", enAction: "Try again in a moment." },
  BAD_RESPONSE: { viTitle: "Máy chủ trả về dữ liệu lạ", viAction: "Thử lại sau; nếu vẫn lỗi hãy báo bộ phận kỹ thuật.", enTitle: "Unexpected server response", enBody: "The server sent a response the app cannot read.", enAction: "Try again later; if it persists, contact support." },
  TOO_MANY_ATTEMPTS: { viTitle: "Thử đăng nhập quá nhiều lần", viAction: "Đợi vài phút rồi thử lại.", enTitle: "Too many attempts", enBody: "Too many failed sign-in attempts.", enAction: "Wait a few minutes and try again." },
  TRANSLATION_FAILED: { viTitle: "Chưa dịch được sang tiếng Anh", viAction: "Bấm \"Dịch lại\" để thử lại.", enTitle: "English translation failed", enBody: "The item was saved but could not be translated yet.", enAction: "Use \"Retranslate\" to try again." },
};

// Duck-typed (not instanceof) so this module has no runtime import and stays loadable by node --test.
function isApiError(err: unknown): err is ApiError {
  return err instanceof Error && err.name === "ApiError";
}

/** Turns any thrown value into the text of the error popup. */
export function describeError(err: unknown, lang: Lang): ErrorView {
  const vi = lang === "vi";
  if (isApiError(err)) {
    const entry = TABLE[err.code];
    if (!entry) {
      return {
        title: vi ? "Đã xảy ra lỗi" : "Something went wrong",
        body: err.message,
        action: vi ? "Thử lại; nếu vẫn lỗi hãy báo bộ phận kỹ thuật." : "Try again; if it persists, contact support.",
        code: err.code,
        requestId: err.requestId,
      };
    }
    return {
      title: vi ? entry.viTitle : entry.enTitle,
      body: vi ? err.message || entry.viTitle : entry.enBody,
      action: vi ? entry.viAction : entry.enAction,
      code: err.code,
      requestId: err.requestId,
    };
  }
  return {
    title: vi ? "Đã xảy ra lỗi" : "Something went wrong",
    body: err instanceof Error ? err.message : String(err),
    action: vi ? "Thử lại; nếu vẫn lỗi hãy báo bộ phận kỹ thuật." : "Try again; if it persists, contact support.",
    code: "UNKNOWN",
  };
}
