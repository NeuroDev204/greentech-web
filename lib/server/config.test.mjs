import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "./config.ts";

const prod = (over = {}) => ({
  DATABASE_URL: "postgres://x", APP_ENV: "production", JWT_SECRET: "0123456789abcdef",
  S3_ACCESS_KEY_ID: "r2-access-user", S3_SECRET_ACCESS_KEY: "r2-secret-key-1",
  MEDIA_PUBLIC_URL: "https://img.gtsol.vn", S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com",
  S3_BUCKET: "greentech", S3_KEY_PREFIX: "greentech/", ...over,
});

test("loadConfig: defaults", () => {
  const c = loadConfig({ DATABASE_URL: "postgres://x", JWT_SECRET: "s" });
  assert.equal(c.s3.bucket, "greentech");
  assert.equal(c.s3.region, "auto");
  assert.equal(c.s3.keyPrefix, "");
  assert.equal(c.translateProvider, "googlefree");
  assert.equal(c.production, false);
});

test("loadConfig: NODE_ENV is ignored, APP_ENV=production sets production", () => {
  const c = loadConfig({ DATABASE_URL: "postgres://x", JWT_SECRET: "s", NODE_ENV: "production" });
  assert.equal(c.production, false);
  assert.equal(loadConfig(prod()).production, true);
});

test("loadConfig: requires DATABASE_URL and JWT_SECRET", () => {
  assert.throws(() => loadConfig({ JWT_SECRET: "s" }), /DATABASE_URL is required/);
  assert.throws(() => loadConfig({ DATABASE_URL: "postgres://x" }), /JWT_SECRET is required/);
});

test("loadConfig: production validation", () => {
  const bad = {
    "short jwt": { JWT_SECRET: "short" },
    "placeholder jwt": { JWT_SECRET: "Change-Me-Change-Me-Change" },
    "missing s3 access": { S3_ACCESS_KEY_ID: "" },
    "placeholder s3 user": { S3_ACCESS_KEY_ID: "change-me-r2-user" },
    "short s3 secret": { S3_SECRET_ACCESS_KEY: "r2" },
    "placeholder s3 secret": { S3_SECRET_ACCESS_KEY: "change-me-r2-secret-8+" },
    "missing s3 endpoint": { S3_ENDPOINT: "" },
    "missing s3 bucket": { S3_BUCKET: "" },
    "prefix without trailing slash": { S3_KEY_PREFIX: "greentech" },
    "prefix with leading slash only": { S3_KEY_PREFIX: "/greentech" },
    "missing media url": { MEDIA_PUBLIC_URL: "" },
    "relative media url": { MEDIA_PUBLIC_URL: "/media" },
    "schemeless media url": { MEDIA_PUBLIC_URL: "img.gtsol.vn" },
    "ftp media url": { MEDIA_PUBLIC_URL: "ftp://img.gtsol.vn" },
  };
  for (const [name, over] of Object.entries(bad)) {
    assert.throws(() => loadConfig(prod(over)), Error, name);
  }
  assert.throws(
    () => loadConfig(prod({ S3_SECRET_ACCESS_KEY: "r2" })),
    /S3_SECRET_ACCESS_KEY must be at least 10 characters and not a change-me placeholder in production/,
  );
});

test("loadConfig: production accepts an empty or slash-terminated key prefix", () => {
  assert.doesNotThrow(() => loadConfig(prod({ S3_KEY_PREFIX: "" })));
  assert.doesNotThrow(() => loadConfig(prod({ S3_KEY_PREFIX: "a/b/" })));
});

test("loadConfig: development allows placeholders", () => {
  assert.doesNotThrow(() =>
    loadConfig({ DATABASE_URL: "postgres://x", JWT_SECRET: "change-me", S3_SECRET_ACCESS_KEY: "minioadmin" }));
});

test("loadConfig: translate provider", () => {
  const c = loadConfig({ DATABASE_URL: "postgres://x", JWT_SECRET: "s", TRANSLATE_PROVIDER: "none" });
  assert.equal(c.translateProvider, "none");
});

test("loadConfig: trims trailing slash of MEDIA_PUBLIC_URL", () => {
  const c = loadConfig({ DATABASE_URL: "postgres://x", JWT_SECRET: "s", MEDIA_PUBLIC_URL: "http://localhost:9000/greentech/" });
  assert.equal(c.mediaPublicUrl, "http://localhost:9000/greentech");
});
