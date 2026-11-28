import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

const gc = await import("./mediaGc.ts");
const m = await import("./media.ts");

const H = 3600_000;
const now = new Date("2026-11-27T12:00:00Z");
const ago = (ms) => new Date(now.getTime() - ms);
const obj = (key, lastModified, host = "http://m/") => ({ key, url: host + key, lastModified });

describe("findOrphans", () => {
  const objs = [
    obj("devices/used.png", ago(48 * H)),
    obj("devices/old-orphan.png", ago(48 * H)),
    obj("devices/fresh-orphan.png", ago(10 * 60_000)),
  ];
  const refs = ["http://m/devices/used.png"];

  it("lists old unreferenced objects and skips fresh ones", () => {
    const got = gc.findOrphans(objs, refs, now, H);
    assert.deepEqual(got.map((o) => o.key), ["devices/old-orphan.png"]);
  });

  it("with no minimum age both orphans are listed", () => {
    assert.equal(gc.findOrphans(objs, refs, now, 0).length, 2);
  });

  it("matches by key when the public URL changed", () => {
    const o = [obj("devices/a.png", ago(48 * H), "https://new.example/greentech/")];
    assert.equal(gc.findOrphans(o, ["http://localhost:9000/greentech/devices/a.png"], now, H).length, 0);
  });

  it("matches product images by key too", () => {
    const o = [obj("products/a.png", ago(48 * H), "https://new.example/greentech/")];
    assert.equal(gc.findOrphans(o, ["https://old.example/greentech/products/a.png"], now, H).length, 0);
    assert.equal(gc.findOrphans(o, [], now, H).length, 1);
  });
});

describe("parseDuration", () => {
  it("reads Go style durations", () => {
    assert.equal(gc.parseDuration("1h"), H);
    assert.equal(gc.parseDuration("30m"), 30 * 60_000);
    assert.equal(gc.parseDuration("1h30m"), 90 * 60_000);
    assert.equal(gc.parseDuration("45s"), 45_000);
    assert.equal(gc.parseDuration("0"), 0);
  });
  it("rejects garbage", () => {
    for (const s of ["", "abc", "1d", "-1h", "1"]) assert.throws(() => gc.parseDuration(s), /duration/, s);
  });
});

describe("runMediaGc with injected storage", () => {
  const objs = [
    obj("devices/orphan.png", ago(48 * H)),
    obj("products/orphan.png", ago(48 * H)),
    obj("other/orphan.png", ago(48 * H)),
  ];
  const mk = (over = {}) => {
    const removed = [];
    return {
      removed,
      deps: {
        now,
        log: () => {},
        list: async (prefix) => objs.filter((o) => o.key.startsWith(prefix)),
        referenced: async () => [],
        remove: async (url) => void removed.push(url),
        ...over,
      },
    };
  };

  it("only lists by default", async () => {
    const { removed, deps } = mk();
    const r = await gc.runMediaGc({ delete: false, minAgeMs: H }, deps);
    assert.deepEqual([r.orphans, r.deleted], [2, 0]);
    assert.deepEqual(removed, []);
  });

  it("deletes devices/ and products/ orphans only when asked", async () => {
    const { removed, deps } = mk();
    const r = await gc.runMediaGc({ delete: true, minAgeMs: H }, deps);
    assert.deepEqual([r.orphans, r.deleted], [2, 2]);
    assert.deepEqual(removed.sort(), ["http://m/devices/orphan.png", "http://m/products/orphan.png"]);
  });

  it("refuses to delete when the referenced-URL query fails", async () => {
    const { removed, deps } = mk({ referenced: async () => { throw new Error("db down"); } });
    await assert.rejects(gc.runMediaGc({ delete: true, minAgeMs: H }, deps), /db down/);
    assert.deepEqual(removed, []);
  });

  it("a failed delete is counted out and does not stop the run", async (t) => {
    t.mock.method(console, "error", () => {});
    const { deps } = mk({ remove: async (u) => { if (u.includes("devices")) throw new Error("boom"); } });
    const r = await gc.runMediaGc({ delete: true, minAgeMs: H }, deps);
    assert.deepEqual([r.orphans, r.deleted], [2, 1]);
  });
});

const s3 = process.env.S3_ENDPOINT && process.env.TEST_DATABASE_URL
  ? {
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION || "us-east-1",
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      bucket: process.env.S3_BUCKET || "greentech",
      keyPrefix: process.env.S3_KEY_PREFIX || "",
    }
  : null;

describe("media-gc against MinIO and the test database", { skip: !s3 }, () => {
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  let pool;
  let db;

  before(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    m.configureMedia({ config: { databaseUrl: "x", jwtSecret: "x", production: false, translateProvider: "none", mediaPublicUrl: process.env.MEDIA_PUBLIC_URL, s3 } });
    const { newTestDb } = await import("./testdb.ts");
    pool = await newTestDb();
    db = await import("./db.ts");
  });
  after(async () => {
    m.configureMedia();
    await pool?.end();
    await db?.getPool().end();
  });

  const upload = async (folder, name) => {
    const r = await m.presignUpload({ folder, filename: name, contentType: "image/png", size: PNG.length });
    const res = await fetch(r.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/png" }, body: PNG });
    assert.equal(res.status, 200, await res.text());
    return r;
  };
  const exists = async (url) => (await fetch(url)).status === 200;

  it("deletes only unreferenced, old-enough objects under devices/ and products/", async () => {
    const used = await upload("devices", "gc-used.png");
    const gal = await upload("products", "gc-gallery.png");
    const orphanDev = await upload("devices", "gc-orphan.png");
    const orphanProd = await upload("products", "gc-orphan.png");
    await pool.query("INSERT INTO products (abbr, name_vi, name_en, category, img_src, gallery) VALUES ('GC1','x','x','removal',$1,$2)", [used.publicUrl, [gal.publicUrl]]);

    // minAge 1h: everything just uploaded is too young, nothing is reported
    const young = await gc.runMediaGc({ delete: true, minAgeMs: H }, { log: () => {} });
    assert.equal(young.orphans, 0);

    const listed = await gc.runMediaGc({ delete: false, minAgeMs: 0 }, { log: () => {} });
    assert.ok(listed.orphans >= 2);
    assert.ok(await exists(orphanDev.publicUrl));

    const r = await gc.runMediaGc({ delete: true, minAgeMs: 0 }, { log: () => {} });
    assert.equal(r.deleted, r.orphans);
    assert.equal(await exists(orphanDev.publicUrl), false);
    assert.equal(await exists(orphanProd.publicUrl), false);
    assert.ok(await exists(used.publicUrl));
    assert.ok(await exists(gal.publicUrl));
    await m.deleteByUrl(used.publicUrl);
    await m.deleteByUrl(gal.publicUrl);
  });
});
