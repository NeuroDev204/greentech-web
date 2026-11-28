import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "./api.ts";
import { uploadImage } from "./uploadImage.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const png = () => new File([new Uint8Array([1, 2, 3])], "a b.png", { type: "image/png" });

describe("uploadImage", () => {
  it("posts the file metadata, PUTs the file and returns the public URL", async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      if (calls.length === 1) {
        return json(201, { success: true, message: "ok", data: { uploadUrl: "https://r2.example/put?sig=1", publicUrl: "https://img.example/devices/x.png" } });
      }
      return new Response(null, { status: 200 });
    };
    const file = png();
    const url = await uploadImage(file, "devices");
    assert.equal(url, "https://img.example/devices/x.png");
    assert.match(calls[0].url, /\/uploads$/);
    assert.equal(calls[0].init.method, "POST");
    assert.deepEqual(JSON.parse(calls[0].init.body), { folder: "devices", filename: "a b.png", contentType: "image/png", size: 3 });
    assert.equal(calls[1].url, "https://r2.example/put?sig=1");
    assert.equal(calls[1].init.method, "PUT");
    assert.equal(calls[1].init.body, file);
    assert.equal(calls[1].init.headers["Content-Type"], "image/png");
  });

  it("maps a failed PUT to MEDIA_UNAVAILABLE", async () => {
    let n = 0;
    globalThis.fetch = async () =>
      ++n === 1 ? json(201, { success: true, message: "ok", data: { uploadUrl: "https://r2.example/put", publicUrl: "https://img.example/x.png" } }) : new Response("boom", { status: 500 });
    await assert.rejects(uploadImage(png(), "devices"), (e) => e instanceof ApiError && e.code === "MEDIA_UNAVAILABLE" && e.status === 0);
  });

  it("aborts a PUT that never answers and maps it to MEDIA_UNAVAILABLE", async () => {
    let n = 0;
    let sawSignal = false;
    globalThis.fetch = (url, init) => {
      if (++n === 1) return Promise.resolve(json(201, { success: true, message: "ok", data: { uploadUrl: "https://r2.example/put", publicUrl: "https://img.example/x.png" } }));
      sawSignal = init.signal instanceof AbortSignal;
      return new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal.reason)));
    };
    const t0 = Date.now();
    await assert.rejects(
      uploadImage(png(), "devices", 50),
      (e) => e instanceof ApiError && e.code === "MEDIA_UNAVAILABLE" && e.status === 0 && e.message === "Kho ảnh tạm thời không phản hồi, vui lòng thử lại.",
    );
    assert.ok(sawSignal);
    assert.ok(Date.now() - t0 < 2000);
  });

  it("maps a PUT network failure to MEDIA_UNAVAILABLE", async () => {
    let n = 0;
    globalThis.fetch = async () => {
      if (++n === 1) return json(201, { success: true, message: "ok", data: { uploadUrl: "https://r2.example/put", publicUrl: "https://img.example/x.png" } });
      throw new TypeError("Failed to fetch");
    };
    await assert.rejects(uploadImage(png(), "products"), (e) => e instanceof ApiError && e.code === "MEDIA_UNAVAILABLE");
  });
});
