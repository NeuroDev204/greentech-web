import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL;
const { POST } = await import("./uploads.ts");
const { newToken } = await import("../auth.ts");
const { createUser } = await import("../users.ts");
const { newTestDb } = await import("../testdb.ts");
const { getPool } = await import("../db.ts");
const { configureMedia } = await import("../media.ts");

const nodeHash = "$2b$10$7YkYoHHmeLmM9d9OsAOwT.PLwr/OGcrUJ4yoOa/HmuRxeK.8GT2J2";
const ctx = { params: Promise.resolve({}) };
const cfg = {
  databaseUrl: "x", jwtSecret: "x", production: false, translateProvider: "none",
  mediaPublicUrl: "https://img.gtsol.vn",
  s3: { endpoint: "http://127.0.0.1:9", region: "auto", accessKeyId: "k", secretAccessKey: "s", bucket: "greentech", keyPrefix: "greentech/" },
};
const req = (body, token) =>
  new Request("http://x/api/uploads", {
    method: "POST",
    headers: token ? { cookie: "jwt=" + token } : {},
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const good = { folder: "devices", filename: "a.png", contentType: "image/png", size: 100 };

describe("POST /api/uploads", { skip: !process.env.TEST_DATABASE_URL }, () => {
  before(() => configureMedia({ config: cfg }));
  after(async () => {
    configureMedia();
    await getPool().end();
  });

  it("requires login", async (t) => {
    await newTestDb(t);
    const res = await POST(req(good), ctx);
    assert.equal(res.status, 401);
  });

  it("returns 201 with uploadUrl and publicUrl", async (t) => {
    await newTestDb(t);
    const u = await createUser({ username: "admin", email: "admin@x.com", passwordHash: nodeHash, isActive: true });
    const token = await newToken(u.id, process.env.JWT_SECRET, new Date());
    const res = await POST(req(good, token), ctx);
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.match(body.data.publicUrl, /^https:\/\/img\.gtsol\.vn\/greentech\/devices\/\d+-[0-9a-f]{8}-a\.png$/);
    assert.ok(body.data.uploadUrl.includes("X-Amz-Signature="));
    assert.equal(res.headers.get("cache-control"), "private, no-store");

    const bad = await POST(req({ ...good, contentType: "image/svg+xml" }, token), ctx);
    assert.equal(bad.status, 415);
    const big = await POST(req({ ...good, size: 6 * 1024 * 1024 }, token), ctx);
    assert.equal(big.status, 413);
    const junk = await POST(req("{nope", token), ctx);
    assert.equal(junk.status, 400);
    assert.equal((await junk.json()).code, "INVALID_JSON");
  });
});
