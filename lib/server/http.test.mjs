import { test } from "node:test";
import assert from "node:assert/strict";
import { AppError, FieldErrors, errStatus, fail, handle, json, parseUUID } from "./http.ts";

const call = (fn, headers = {}, method = "GET") =>
  handle(fn)(new Request("http://x/api/t", { method, headers }), { params: Promise.resolve({}) });

test("json: success envelope, null data and empty array", async () => {
  const a = json(200, "ok", null);
  assert.equal(a.status, 200);
  assert.match(await a.text(), /"data":null/);
  assert.match(await json(200, "ok", []).text(), /"data":\[\]/);
  assert.match(json(200, "ok", null).headers.get("content-type"), /^application\/json/);
});

test("json: warnings included only when non-empty", async () => {
  const w = await json(201, "ok", { a: 1 }, [{ code: "TRANSLATION_FAILED", message: "m" }]).json();
  assert.equal(w.success, true);
  assert.equal(w.warnings[0].code, "TRANSLATION_FAILED");
  assert.ok(!("warnings" in (await json(200, "ok", null, []).json())));
  assert.ok(!("warnings" in (await json(200, "ok", null).json())));
});

test("handle: AppError envelope with details and request id", async () => {
  const res = await call(async () => { throw fail("CATEGORY_HAS_DEVICES", "x").withDetails({ deviceCount: 3 }); }, {}, "DELETE");
  const body = await res.json();
  assert.equal(res.status, 409);
  assert.equal(body.success, false);
  assert.equal(body.code, "CATEGORY_HAS_DEVICES");
  assert.equal(body.message, "x");
  assert.equal(body.details.deviceCount, 3);
  assert.match(body.requestId, /^[0-9a-f]{16}$/);
  assert.equal(res.headers.get("x-request-id"), body.requestId);
});

test("handle: errStatus maps to generic codes", () => {
  for (const [status, code] of [[400, "BAD_REQUEST"], [401, "UNAUTHORIZED"], [404, "NOT_FOUND"], [409, "CONFLICT"], [500, "INTERNAL"]]) {
    const e = errStatus(status, "m");
    assert.equal(e.code, code);
    assert.equal(e.status, status);
  }
});

test("fail: status table", () => {
  const table = {
    VALIDATION_FAILED: 400, INVALID_QUERY: 400, INVALID_ID: 400, INVALID_JSON: 400, BAD_REQUEST: 400,
    UNAUTHORIZED: 401, SESSION_EXPIRED: 401, TOO_MANY_ATTEMPTS: 429,
    NOT_FOUND: 404, DEVICE_NOT_FOUND: 404, CATEGORY_NOT_FOUND: 404,
    CATEGORY_DELETED: 409, CATEGORY_HAS_DEVICES: 409, CATEGORY_HAS_TRASHED_DEVICES: 409,
    CATEGORY_NAME_TAKEN: 409, NOT_IN_TRASH: 409, CONFLICT: 409,
    FILE_TOO_LARGE: 413, BODY_TOO_LARGE: 413, FILE_TYPE_NOT_ALLOWED: 415,
    MEDIA_UNAVAILABLE: 503, DB_TIMEOUT: 503, INTERNAL: 500,
  };
  for (const [code, status] of Object.entries(table)) assert.equal(fail(code, "m").status, status, code);
});

test("FieldErrors: empty is null, first message per field wins", async () => {
  assert.equal(new FieldErrors().err(), null);
  const f = new FieldErrors();
  f.add("nameVi", "a");
  f.add("nameVi", "ignored");
  f.add("price", "b");
  const res = await call(async () => { throw f.err(); }, {}, "POST");
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.code, "VALIDATION_FAILED");
  assert.deepEqual(body.fields, { nameVi: "a", price: "b" });
});

test("handle: unknown error -> 500 INTERNAL without leaking detail", async () => {
  const orig = console.error;
  console.error = () => {};
  let res;
  try { res = await call(async () => { throw new Error("db password leaked"); }); } finally { console.error = orig; }
  const text = await res.text();
  const body = JSON.parse(text);
  assert.equal(res.status, 500);
  assert.equal(body.code, "INTERNAL");
  assert.equal(body.message, "Đã xảy ra lỗi máy chủ. Vui lòng thử lại sau.");
  assert.ok(!text.includes("db password leaked"));
  assert.equal(res.headers.get("x-request-id"), body.requestId);
});

test("handle: pg errors are mapped", async () => {
  const res = await call(async () => { throw Object.assign(new Error("x"), { code: "57014" }); });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, "DB_TIMEOUT");
});

test("handle: request id reuse and rejection", async () => {
  let res = await call(async () => json(200, "ok", null), { "x-request-id": "<script>" });
  assert.match(res.headers.get("x-request-id"), /^[0-9a-f]{16}$/);
  res = await call(async () => json(200, "ok", null), { "x-request-id": "abc-12345678" });
  assert.equal(res.headers.get("x-request-id"), "abc-12345678");
  res = await call(async () => { throw fail("NOT_FOUND", "m"); }, { "x-request-id": "abc-12345678" });
  assert.equal((await res.json()).requestId, "abc-12345678");
});

test('handle: default Cache-Control is "private, no-store" unless the handler set one', async () => {
  let res = await call(async () => json(200, "ok", null));
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  res = await call(async () => { throw fail("NOT_FOUND", "m"); });
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  res = await call(async () => {
    const r = json(200, "ok", null);
    r.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
    return r;
  });
  assert.equal(res.headers.get("cache-control"), "public, max-age=0, must-revalidate");
});

test("parseUUID", () => {
  assert.throws(() => parseUUID("abc"), (e) =>
    e instanceof AppError && e.status === 400 && e.code === "INVALID_ID" && e.message === "Mã định danh không hợp lệ.");
  assert.equal(parseUUID("123E4567-E89B-12D3-A456-426614174000"), "123e4567-e89b-12d3-a456-426614174000");
});

test("catch-all route answers NOT_FOUND envelope", async () => {
  const mod = await import("../../app/api/[...path]/route.ts");
  for (const m of ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]) {
    const res = await mod[m](new Request("http://x/api/nope", { method: m }), { params: Promise.resolve({ path: ["nope"] }) });
    assert.equal(res.status, 404, m);
    if (m !== "HEAD") {
      const b = await res.json();
      assert.equal(b.code, "NOT_FOUND");
      assert.equal(b.message, "Không tìm thấy đường dẫn.");
    }
  }
});
