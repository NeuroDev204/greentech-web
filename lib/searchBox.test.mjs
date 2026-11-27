import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { reconcileText } from "./searchBox.ts";

describe("reconcileText", () => {
  it("keeps what the user typed after the URL catches up with an earlier debounce", () => {
    // typed "đèn", debounce pushed "đèn", user kept typing " led" before the URL change landed
    assert.deepEqual(reconcileText("đèn led", "đèn", ["đèn"]), { text: "đèn led", pending: [] });
  });

  it("copes with two pushes in flight", () => {
    assert.deepEqual(reconcileText("đèn led", "đèn", ["đèn", "đèn led"]), { text: "đèn led", pending: ["đèn led"] });
    assert.deepEqual(reconcileText("đèn led", "đèn led", ["đèn led"]), { text: "đèn led", pending: [] });
  });

  it("adopts the URL when it changed from outside (Back, shared link, reset)", () => {
    assert.deepEqual(reconcileText("đèn led", "máy bơm", ["đèn"]), { text: "máy bơm", pending: [] });
    assert.deepEqual(reconcileText("đèn", "", ["đèn"]), { text: "", pending: [] });
  });

  it("keeps the box when the URL already matches it", () => {
    assert.deepEqual(reconcileText("đèn ", "đèn", []), { text: "đèn ", pending: [] });
  });
});
