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

test("fromPG: connection-level failures map to DB_TIMEOUT 503", () => {
  const msgs = ["timeout exceeded when trying to connect", "Connection terminated unexpectedly", "Connection terminated due to connection timeout"];
  const codes = ["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "57P01", "57P02", "57P03", "08000", "08006", "08001", "08P01"];
  const errs = [...msgs.map((m) => new Error(m)), ...codes.map((c) => Object.assign(new Error("x"), { code: c }))];
  for (const e of errs) {
    const out = fromPG(e);
    assert.ok(out instanceof AppError, e.message + e.code);
    assert.equal(out.code, "DB_TIMEOUT", e.message + e.code);
    assert.equal(out.status, 503);
    assert.equal(out.message, "Cơ sở dữ liệu phản hồi quá chậm, vui lòng thử lại.");
  }
});

test("a pool pointing at a closed port rejects quickly and handle() answers 503 DB_TIMEOUT", async () => {
  const net = await import("node:net");
  const srv = net.createServer().listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  const port = srv.address().port;
  await new Promise((r) => srv.close(r));
  process.env.DATABASE_URL = "postgres://u:p@127.0.0.1:" + port + "/x";
  process.env.JWT_SECRET ||= "s";
  const { handle } = await import("./http.ts");
  const { query, getPool } = await import("./db.ts");
  const h = handle(async () => {
    await query("SELECT 1");
    return new Response("never");
  });
  const t0 = Date.now();
  const res = await h(new Request("http://x/api/y"), { params: Promise.resolve({}) });
  assert.ok(Date.now() - t0 < 6000);
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, "DB_TIMEOUT");
  await getPool().end();
});

test("fromPG: unknown errors pass through, AppError untouched", () => {
  const plain = new Error("boom");
  assert.equal(fromPG(plain), plain);
  assert.equal(fromPG(null), null);
  const own = fail("NOT_IN_TRASH", "x");
  assert.equal(fromPG(own), own);
});
