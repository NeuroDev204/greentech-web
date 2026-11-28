import { test } from "node:test";
import assert from "node:assert/strict";
import { fromPG } from "./pgerr.ts";
import { AppError, fail } from "./http.ts";

const pg = (code, constraint = "") => Object.assign(new Error("pg"), { code, constraint });

test("fromPG: maps database errors", () => {
  const cases = [
    ["deleted category", pg("GT001"), "CATEGORY_DELETED"],
    ["has devices", pg("GT002"), "CATEGORY_HAS_DEVICES"],
    ["spec category", pg("GT003"), "VALIDATION_FAILED"],
    ["name taken", pg("23505", "device_categories_name_active_uidx"), "CATEGORY_NAME_TAKEN"],
    ["device dup", pg("23505", "devices_brand_name_uidx"), "CONFLICT"],
    ["brand dup", pg("23505", "brands_name_uidx"), "CONFLICT"],
    ["other unique", pg("23505", "other_idx"), "CONFLICT"],
    ["fk", pg("23503", "x"), "CONFLICT"],
    ["statement timeout", pg("57014"), "DB_TIMEOUT"],
    ["client query timeout", { message: "Query read timeout" }, "DB_TIMEOUT"],
  ];
  for (const [name, err, code] of cases) {
    const out = fromPG(err);
    assert.ok(out instanceof AppError, name);
    assert.equal(out.code, code, name);
  }
  assert.equal(fromPG(pg("GT003")).fields.category, "Thông số biến tần chỉ dùng cho danh mục biến tần.");
  assert.equal(fromPG({ message: "Query read timeout" }).status, 503);
});

test("fromPG: unknown errors pass through, AppError untouched", () => {
  const plain = new Error("boom");
  assert.equal(fromPG(plain), plain);
  assert.equal(fromPG(null), null);
  const own = fail("NOT_IN_TRASH", "x");
  assert.equal(fromPG(own), own);
});
