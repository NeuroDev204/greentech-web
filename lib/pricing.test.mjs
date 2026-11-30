import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { salePrice } = await import("./pricing.ts");

describe("salePrice", () => {
  it("rounds up to 10,000 (owner's example)", () => assert.equal(salePrice(10345205, 0), 10350000));
  it("adds the percent", () => {
    assert.equal(salePrice(10000000, 20), 12000000);
    assert.equal(salePrice(12100000, 20), 14520000);
  });
  it("an exact multiple stays, one over goes up", () => {
    assert.equal(salePrice(8625000, 20), 10350000);
    assert.equal(salePrice(8625001, 20), 10360000);
  });
  it("fractional percent has no float drift", () => {
    assert.equal(salePrice(1234567, 12.5), 1390000);
    assert.equal(salePrice(3000000, 33.33), 4000000);
  });
  it("zero and tiny costs", () => {
    assert.equal(salePrice(0, 20), 0);
    assert.equal(salePrice(1, 20), 10000);
  });
  it("huge cost stays exact", () => assert.equal(salePrice(1_000_000_000_000, 1000), 11_000_000_000_000));
});
