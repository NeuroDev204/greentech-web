import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTermsContent } from "./terms.ts";
import { CONTACT } from "./contact.ts";

describe("getTermsContent", () => {
  it("returns matching 5 summary points and 8 numbered sections for vi and en", () => {
    const vi = getTermsContent("vi");
    const en = getTermsContent("en");

    assert.equal(vi.summary.length, 5);
    assert.equal(en.summary.length, 5);
    assert.equal(vi.sections.length, 8);
    assert.equal(en.sections.length, 8);

    assert.deepEqual(
      vi.sections.map((s) => ({ id: s.id, num: s.num })),
      en.sections.map((s) => ({ id: s.id, num: s.num }))
    );
    assert.deepEqual(
      vi.sections.map((s) => s.num),
      ["01", "02", "03", "04", "05", "06", "07", "08"]
    );
  });

  it("includes GreenTech Solution, non-empty clauses, and CONTACT email", () => {
    for (const lang of ["vi", "en"]) {
      const content = getTermsContent(lang);
      const joined = content.sections.flatMap((s) => [s.title, ...s.body]).join(" ");
      assert.match(joined, /GreenTech Solution/);
      assert.ok(joined.includes(CONTACT.email));
      for (const s of content.sections) {
        assert.ok(s.title.trim().length > 0);
        assert.ok(s.body.length >= 2);
        for (const p of s.body) assert.ok(p.trim().length > 0);
      }
    }
  });

  it("falls back to vi for unknown lang values", () => {
    assert.deepEqual(getTermsContent("fr"), getTermsContent("vi"));
    assert.deepEqual(getTermsContent(""), getTermsContent("vi"));
  });
});
