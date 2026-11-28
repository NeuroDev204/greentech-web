import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "./api.ts";
import { describeError } from "./errorMessages.ts";

const err = (code, message, status = 409, extra = {}) => new ApiError(status, code, message, extra);

describe("describeError", () => {
  it("uses the server message in Vietnamese and the table text in English", () => {
    const e = err("CATEGORY_HAS_DEVICES", "Danh mục \"A\" còn 3 thiết bị.");
    const vi = describeError(e, "vi");
    const en = describeError(e, "en");
    assert.equal(vi.body, "Danh mục \"A\" còn 3 thiết bị.");
    assert.equal(vi.code, "CATEGORY_HAS_DEVICES");
    assert.notEqual(en.body, vi.body);
    assert.match(en.body, /devices/i);
    assert.ok(vi.title && vi.action && en.title && en.action);
  });

  it("describes a lost connection", () => {
    const v = describeError(err("NETWORK_ERROR", "Không thể kết nối tới máy chủ", 0), "vi");
    assert.equal(v.title, "Không kết nối được máy chủ");
    assert.equal(v.action, "Kiểm tra kết nối mạng rồi thử lại.");
  });

  it("carries the request id for support", () => {
    assert.equal(describeError(err("INTERNAL", "x", 500, { requestId: "r1" }), "vi").requestId, "r1");
  });

  it("falls back for unknown codes and plain errors", () => {
    const unknown = describeError(err("SOMETHING_NEW", "Chi tiết từ máy chủ", 418), "vi");
    assert.equal(unknown.body, "Chi tiết từ máy chủ");
    assert.ok(unknown.title.length > 0);
    const plain = describeError(new Error("boom"), "en");
    assert.equal(plain.body, "boom");
    assert.equal(plain.code, "UNKNOWN");
  });

  it("covers every code the API can send", () => {
    for (const code of [
      "VALIDATION_FAILED", "INVALID_QUERY", "INVALID_ID", "INVALID_JSON", "BAD_REQUEST", "UNAUTHORIZED", "SESSION_EXPIRED",
      "NOT_FOUND", "DEVICE_NOT_FOUND", "CATEGORY_NOT_FOUND", "CATEGORY_DELETED", "CATEGORY_HAS_DEVICES",
      "CATEGORY_HAS_TRASHED_DEVICES", "CATEGORY_NAME_TAKEN", "NOT_IN_TRASH", "CONFLICT", "FILE_TOO_LARGE",
      "FILE_TYPE_NOT_ALLOWED", "BODY_TOO_LARGE", "MEDIA_UNAVAILABLE", "DB_TIMEOUT", "INTERNAL", "NETWORK_ERROR",
      "TIMEOUT", "BAD_RESPONSE", "TRANSLATION_FAILED", "TOO_MANY_ATTEMPTS",
    ]) {
      const en = describeError(err(code, "server text", 400), "en");
      assert.ok(en.title && en.body && en.action, code);
      assert.notEqual(en.body, "server text", code + " needs its own English text");
    }
  });
});
