import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lastPageIfPast } from "./pagination.ts";

describe("lastPageIfPast", () => {
  it("returns the last page when the current one no longer exists", () => {
    assert.equal(lastPageIfPast(2, 1), 1);
    assert.equal(lastPageIfPast(999, 5), 5);
  });

  it("returns null when the page exists", () => {
    assert.equal(lastPageIfPast(1, 1), null);
    assert.equal(lastPageIfPast(3, 5), null);
  });

  it("returns null when there are no results at all (nothing to clamp to)", () => {
    assert.equal(lastPageIfPast(1, 0), null);
    assert.equal(lastPageIfPast(4, 0), null);
  });
});
