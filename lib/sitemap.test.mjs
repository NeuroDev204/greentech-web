import { describe, it } from "node:test";
import assert from "node:assert/strict";
import sitemap from "../app/sitemap.ts";

describe("sitemap", () => {
  it("includes https://gtsol.vn/terms alongside core public routes", () => {
    const urls = sitemap().map((entry) => entry.url);
    assert.ok(urls.includes("https://gtsol.vn/terms"));
    assert.ok(urls.includes("https://gtsol.vn"));
  });
});
