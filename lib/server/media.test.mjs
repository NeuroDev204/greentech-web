import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";

const m = await import("./media.ts");

const base = { databaseUrl: "x", jwtSecret: "x", production: false, translateProvider: "none" };
const prodCfg = {
  ...base,
  mediaPublicUrl: "https://img.gtsol.vn",
  s3: { endpoint: "http://127.0.0.1:9", region: "auto", accessKeyId: "k", secretAccessKey: "s", bucket: "greentech", keyPrefix: "greentech/" },
};
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

const code = (c) => (e) => e.code === c;

describe("media pure functions", () => {
  before(() => m.configureMedia({ config: prodCfg }));
  after(() => m.configureMedia());

  it("safeName strips directories and unsafe chars, caps length", () => {
    assert.equal(m.safeName("../../a b.png"), "a-b.png");
    assert.equal(m.safeName("C:\\x\\y z.jpg"), "y-z.jpg");
    assert.ok(m.safeName("x".repeat(300) + ".png").length <= 100);
  });

  it("objectKey has a random suffix", () => {
    const now = new Date(1700000000000);
    const a = m.objectKey("devices", "a b.png", now);
    const b = m.objectKey("devices", "a b.png", now);
    assert.notEqual(a, b);
    for (const k of [a, b]) assert.match(k, /^devices\/1700000000000-[0-9a-f]{8}-a-b\.png$/);
  });

  it("publicUrl with prefix greentech/", () => {
    assert.equal(m.publicUrl("devices/x.png"), "https://img.gtsol.vn/greentech/devices/x.png");
    assert.equal(m.publicUrl("/devices/x.png"), "https://img.gtsol.vn/greentech/devices/x.png");
  });

  it("keyFromUrl accepts our urls", () => {
    assert.equal(m.keyFromUrl("https://img.gtsol.vn/greentech/devices/1-a.png"), "devices/1-a.png");
    assert.equal(m.keyFromUrl("https://img.gtsol.vn/greentech/devices/1-a.png", "devices"), "devices/1-a.png");
    assert.equal(m.keyFromUrl("https://img.gtsol.vn/greentech/products/1-a.png", "products"), "products/1-a.png");
  });

  it("keyFromUrl rejects other host, other folder, '..', bare folder", () => {
    for (const url of [
      "https://evil.example/greentech/devices/a.png",
      "https://img.gtsol.vn.evil.example/greentech/devices/a.png",
      "https://img.gtsol.vn/other/devices/a.png",
      "https://img.gtsol.vn/greentech/products/a.png",
      "https://img.gtsol.vn/greentech/devices/../products/a.png",
      "https://img.gtsol.vn/greentech/devices/",
      "/uploads/devices/a.png",
      "",
    ]) {
      assert.equal(m.keyFromUrl(url, "devices"), null, url);
    }
    assert.equal(m.keyFromUrl("https://img.gtsol.vn/greentech/devices/../x.png"), null);
  });

  it("sniff: png/jpeg/gif/webp accepted, pdf and svg rejected", () => {
    assert.equal(m.sniffImageType(PNG), "image/png");
    assert.equal(m.sniffImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0])), "image/jpeg");
    assert.equal(m.sniffImageType(Buffer.from("GIF89a....")), "image/gif");
    assert.equal(m.sniffImageType(Buffer.from("GIF87a....")), "image/gif");
    assert.equal(m.sniffImageType(Buffer.from("RIFF\0\0\0\0WEBPVP8 ")), "image/webp");
    assert.equal(m.sniffImageType(Buffer.from("RIFF\0\0\0\0WAVEfmt ")), null);
    assert.equal(m.sniffImageType(Buffer.from("%PDF-1.4")), null);
    assert.equal(m.sniffImageType(Buffer.from('<?xml version="1.0"?><svg/>')), null);
    assert.equal(m.sniffImageType(new Uint8Array()), null);
  });

  it("presignUpload rejects 5 MB + 1, svg, bad folder, empty", async () => {
    const ok = { folder: "devices", filename: "a.png", contentType: "image/png", size: 10 };
    await assert.rejects(m.presignUpload({ ...ok, size: 5 * 1024 * 1024 + 1 }), code("FILE_TOO_LARGE"));
    await assert.rejects(m.presignUpload({ ...ok, contentType: "image/svg+xml" }), code("FILE_TYPE_NOT_ALLOWED"));
    await assert.rejects(m.presignUpload({ ...ok, folder: "other" }), code("BAD_REQUEST"));
    await assert.rejects(m.presignUpload({ ...ok, size: 0 }), code("BAD_REQUEST"));
  });

  it("presignUpload signs a PUT under the key prefix", async () => {
    const r = await m.presignUpload({ folder: "products", filename: "a b.png", contentType: "image/png", size: 10 });
    assert.match(r.key, /^products\/\d+-[0-9a-f]{8}-a-b\.png$/);
    assert.equal(r.publicUrl, "https://img.gtsol.vn/greentech/" + r.key);
    const u = new URL(r.uploadUrl);
    assert.equal(u.pathname, "/greentech/greentech/" + r.key);
    assert.equal(u.searchParams.get("X-Amz-Expires"), "600");
    assert.ok(!u.searchParams.has("x-amz-checksum-crc32"));
  });

  it("deleteByUrl ignores foreign urls (no client call)", async () => {
    await m.deleteByUrl("https://elsewhere.example/a.png");
    await m.deleteByUrl("");
  });
});

describe("media storage failures", () => {
  after(() => m.configureMedia());

  for (const [op, failing] of [["head", "HeadObjectCommand"], ["get", "GetObjectCommand"]]) {
    it(`${op} failure is logged and becomes MEDIA_UNAVAILABLE`, async (t) => {
      const boom = Object.assign(new Error("InvalidAccessKeyId"), { name: "InvalidAccessKeyId", $metadata: { httpStatusCode: 403 } });
      const client = {
        send: async (cmd) => {
          if (cmd.constructor.name === failing) throw boom;
          return { ContentLength: 10 };
        },
      };
      m.configureMedia({ config: prodCfg, client });
      const logged = t.mock.method(console, "error", () => {});
      await assert.rejects(
        m.verifyUploaded("https://img.gtsol.vn/greentech/devices/a.png", "devices"),
        (e) => e.code === "MEDIA_UNAVAILABLE" && e.message === "Kho ảnh tạm thời không phản hồi, vui lòng thử lại.",
      );
      assert.equal(logged.mock.callCount(), 1);
      const args = logged.mock.calls[0].arguments;
      assert.ok(String(args[0]).includes(op) && String(args[0]).includes("greentech/devices/a.png"), String(args[0]));
      assert.equal(args[1], boom);
    });
  }
});

const s3 = process.env.S3_ENDPOINT
  ? {
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION || "us-east-1",
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      bucket: process.env.S3_BUCKET || "greentech",
      keyPrefix: process.env.S3_KEY_PREFIX || "",
    }
  : null;

describe("media against S3 (MinIO/R2)", { skip: !s3 }, () => {
  before(() => m.configureMedia({ config: { ...base, mediaPublicUrl: process.env.MEDIA_PUBLIC_URL, s3 } }));
  after(() => m.configureMedia());

  const upload = async (folder, name, type, body) => {
    const r = await m.presignUpload({ folder, filename: name, contentType: type, size: body.length });
    const res = await fetch(r.uploadUrl, { method: "PUT", headers: { "Content-Type": type }, body });
    assert.equal(res.status, 200, await res.text());
    return r;
  };
  const exists = async (url) => (await fetch(url)).status === 200;

  it("presign -> PUT -> verifyUploaded ok, listed, publicly readable, deletable", async () => {
    const r = await upload("devices", "tiny.png", "image/png", PNG);
    await m.verifyUploaded(r.publicUrl, "devices");
    const pub = await fetch(r.publicUrl);
    assert.equal(pub.status, 200);
    assert.deepEqual(Buffer.from(await pub.arrayBuffer()), PNG);
    assert.ok((await m.listKeys("devices/")).some((o) => o.url === r.publicUrl && o.key === r.key));
    await assert.rejects(m.verifyUploaded(r.publicUrl, "products"), code("VALIDATION_FAILED"));
    await m.deleteByUrl(r.publicUrl);
    assert.equal(await exists(r.publicUrl), false);
  });

  it("a PDF uploaded as image/png is rejected and deleted", async () => {
    const r = await upload("devices", "fake.png", "image/png", Buffer.from("%PDF-1.4 not an image at all"));
    await assert.rejects(m.verifyUploaded(r.publicUrl, "devices"), code("FILE_TYPE_NOT_ALLOWED"));
    assert.equal(await exists(r.publicUrl), false);
  });

  it("a missing object fails validation on field image", async () => {
    const url = m.publicUrl("devices/does-not-exist.png");
    await assert.rejects(m.verifyUploaded(url, "devices"), (e) => e.code === "VALIDATION_FAILED" && !!e.fields.image);
  });

  it("a signed PUT with a different size is refused", async () => {
    const r = await m.presignUpload({ folder: "devices", filename: "x.png", contentType: "image/png", size: 5 });
    const res = await fetch(r.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/png" }, body: PNG });
    assert.notEqual(res.status, 200);
  });
});
