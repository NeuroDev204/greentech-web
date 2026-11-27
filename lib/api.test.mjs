import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { ApiError, adminApi, apiRequest } from "./api.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("apiRequest", () => {
  it("parses a success envelope with warnings and sends credentials", async () => {
    let seen;
    globalThis.fetch = async (url, init) => {
      seen = { url, init };
      return json(201, { success: true, message: "ok", data: { a: 1 }, warnings: [{ code: "TRANSLATION_FAILED", message: "m" }] });
    };
    const r = await apiRequest("/devices", { method: "POST" });
    assert.deepEqual(r.data, { a: 1 });
    assert.equal(r.message, "ok");
    assert.equal(r.warnings[0].code, "TRANSLATION_FAILED");
    assert.equal(seen.init.credentials, "include");
    assert.equal(seen.init.cache, "no-store");
    assert.match(seen.url, /\/devices$/);
  });

  it("returns an empty warnings list when the server sends none", async () => {
    globalThis.fetch = async () => json(200, { success: true, message: "ok", data: null });
    const r = await apiRequest("/x");
    assert.deepEqual(r.warnings, []);
    assert.equal(r.data, null);
  });

  it("maps an error envelope to ApiError", async () => {
    globalThis.fetch = async () =>
      json(409, { success: false, code: "CATEGORY_HAS_DEVICES", message: "x", fields: { a: "b" }, details: { deviceCount: 3 }, requestId: "abc123" });
    await assert.rejects(apiRequest("/x", { method: "DELETE" }), (e) => {
      assert.ok(e instanceof ApiError);
      assert.equal(e.status, 409);
      assert.equal(e.code, "CATEGORY_HAS_DEVICES");
      assert.equal(e.message, "x");
      assert.deepEqual(e.fields, { a: "b" });
      assert.equal(e.details.deviceCount, 3);
      assert.equal(e.requestId, "abc123");
      return true;
    });
  });

  it("falls back to HTTP_<status> when the envelope has no code", async () => {
    globalThis.fetch = async () => json(500, { success: false, message: "boom" });
    await assert.rejects(apiRequest("/x"), (e) => e.code === "HTTP_500" && e.status === 500 && e.message === "boom");
  });

  it("turns a network failure into NETWORK_ERROR", async () => {
    globalThis.fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    await assert.rejects(apiRequest("/x"), (e) => e instanceof ApiError && e.code === "NETWORK_ERROR" && e.status === 0);
  });

  it("turns a timeout into TIMEOUT", async () => {
    globalThis.fetch = (url, init) =>
      new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
    await assert.rejects(apiRequest("/x", { timeoutMs: 20 }), (e) => e instanceof ApiError && e.code === "TIMEOUT" && e.status === 0);
  });

  it("rethrows a caller abort untouched", async () => {
    globalThis.fetch = (url, init) =>
      new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
    const controller = new AbortController();
    const p = apiRequest("/x", { signal: controller.signal });
    controller.abort();
    await assert.rejects(p, (e) => !(e instanceof ApiError) && e.name === "AbortError");
  });

  it("reports an HTML gateway page as BAD_RESPONSE", async () => {
    globalThis.fetch = async () => new Response("<html>Bad gateway</html>", { status: 502 });
    await assert.rejects(apiRequest("/x"), (e) => e.code === "BAD_RESPONSE" && e.status === 502);
  });

  it("works without AbortSignal.any (browsers older than Chrome 116 / Safari 17.4)", async () => {
    const realAny = AbortSignal.any;
    AbortSignal.any = undefined;
    try {
      // like the real fetch: an already-aborted signal rejects immediately
      globalThis.fetch = (url, init) =>
        new Promise((_, reject) => {
          if (init.signal.aborted) return reject(init.signal.reason);
          init.signal.addEventListener("abort", () => reject(init.signal.reason));
        });
      const controller = new AbortController();
      const p = apiRequest("/x", { signal: controller.signal });
      controller.abort();
      await assert.rejects(p, (e) => !(e instanceof ApiError) && e.name === "AbortError");
      const pre = new AbortController();
      pre.abort();
      await assert.rejects(apiRequest("/x", { signal: pre.signal }), (e) => !(e instanceof ApiError) && e.name === "AbortError");
      await assert.rejects(apiRequest("/x", { signal: new AbortController().signal, timeoutMs: 20 }), (e) => e instanceof ApiError && e.code === "TIMEOUT");
      await assert.rejects(apiRequest("/x", { timeoutMs: 20 }), (e) => e instanceof ApiError && e.code === "TIMEOUT");
    } finally {
      AbortSignal.any = realAny;
    }
  });

  it("adminApi resolves just the data", async () => {
    globalThis.fetch = async () => json(200, { success: true, message: "ok", data: [1, 2] });
    assert.deepEqual(await adminApi("/x"), [1, 2]);
  });
});
