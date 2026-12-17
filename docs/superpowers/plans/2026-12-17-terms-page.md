# Terms Page (`/terms`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the bilingual (`/terms`) Terms of Use page for GreenTech Solution matching the approved design (`Cách 1`: sticky table of contents + 5-point quick summary + 8 numbered clauses + bottom contact CTA) and register it in `app/sitemap.ts`.

**Architecture:** Separate bilingual legal copy and helper functions into `lib/terms.ts` (consuming `CONTACT` from `lib/contact.ts`) so `lib/i18n.tsx` stays compact and `lib/terms.ts` is directly unit-testable with Node's native test runner. Render the UI in a focused client component `components/terms/TermsContent.tsx` reusing `PageHero` (no hero image, no subtitle pills) and `useI18n()`, wrapped by server page `app/terms/page.tsx` exporting Next.js `Metadata`.

**Tech Stack:** Next.js 16 App Router, React 18, TypeScript, Tailwind CSS, `lucide-react`, Node native test runner (`node --test`).

**Spec:** `docs/superpowers/specs/2026-12-17-terms-page-design.md`

## Global Constraints

- Follow existing visual design: `PageHero` (`#f6f3ea` cream background, blobs, no extra date/scope pills under subtitle), `.clay` / `.clay-sm` cards, `#16a34a` / `#052e16` green accents, `Cabin` font.
- Bilingual support (`vi` and `en`) driven by `useI18n()` from `lib/i18n.tsx`; keep long-form legal copy out of `lib/i18n.tsx` inside `lib/terms.ts`.
- Entity name must be **GreenTech Solution**; reuse `CONTACT` from `lib/contact.ts` (`info@gtsol.vn`, `+84 337 542 691`, `tel:+840337542691`, `mailto:info@gtsol.vn`) rather than duplicating contact strings.
- Do not build `/privacy`, admin CMS, or checkout/payment flows.

## Review Focus

1. **Bilingual parity drift (`vi` vs `en`):** Switching language leaves missing summary points or mismatched section IDs/numbers (`01`–`08`) — pinned by `lib/terms.test.mjs` in Task 1.
2. **Runtime fallback for unexpected `lang` value:** Calling `getTermsContent` with an unknown locale throws or returns `undefined` — pinned by `lib/terms.test.mjs` fallback test in Task 1.
3. **Contact info drift from `lib/contact.ts`:** `/terms` displays stale email/phone instead of `CONTACT` — pinned by `lib/terms.test.mjs` asserting `CONTACT.email` presence in Task 1.
4. **Sticky navbar covering anchored headings (`#sec-<id>`):** Clicking a TOC item scrolls the heading under the `h-20` (80px) sticky `Navbar` — pinned by `scroll-mt-24` requirement and anchor verification in Task 3.
5. **Missing `/terms` in `app/sitemap.ts`:** Search engines miss `/terms` because `sitemap()` omits it — pinned by `lib/sitemap.test.mjs` in Task 2.

---

### Task 1: Bilingual Terms Data & Helper (`lib/terms.ts`)

**Files:**
- Create: `lib/terms.ts`
- Test: `lib/terms.test.mjs`

**Interfaces:**
- Consumes: `CONTACT` from `./contact.ts`
- Produces:
  - `export type TermsLang = "vi" | "en";`
  - `export interface TermsSection { id: string; num: string; title: string; body: string[]; }`
  - `export interface TermsContent { heroLabel: string; heroTitle: string; heroSubtitle: string; summaryBadge: string; summaryTitle: string; summary: string[]; tocTitle: string; sections: TermsSection[]; contactTitle: string; contactDescription: string; contactCta: string; officeAddress: string; }`
  - `export const OFFICE_ADDRESS: Record<TermsLang, string>;`
  - `export function getTermsContent(lang: string): TermsContent;`

- [ ] **Step 1: Write the failing test in `lib/terms.test.mjs`**

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test lib/terms.test.mjs`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `./terms.ts`.

- [ ] **Step 3: Implement `lib/terms.ts`**

Create `lib/terms.ts` exporting `TermsLang`, `TermsSection`, `TermsContent`, `OFFICE_ADDRESS`, and `getTermsContent(lang: string): TermsContent`. Populate the exact 5 summary points and 8 sections (`scope`, `quotes`, `technical`, `warranty`, `ip`, `conduct`, `liability`, `law` numbered `"01"`–`"08"`) in both `"vi"` and `"en"`, interpolating `CONTACT.email` and `OFFICE_ADDRESS[lang]` in section `08`, and falling back to `"vi"` when `lang !== "en"`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test lib/terms.test.mjs`
Expected: PASS (3 tests passing).

- [ ] **Step 5: Commit**

```bash
git add lib/terms.ts lib/terms.test.mjs
git commit -m "feat(terms): add bilingual terms content module and unit tests"
```

---

### Task 2: Sitemap Registration (`app/sitemap.ts`)

**Files:**
- Modify: `app/sitemap.ts:5-14`
- Test: `lib/sitemap.test.mjs`

**Interfaces:**
- Consumes: `sitemap` default export from `../app/sitemap.ts`
- Produces: `https://gtsol.vn/terms` entry in `sitemap()` output

- [ ] **Step 1: Write the failing test in `lib/sitemap.test.mjs`**

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test lib/sitemap.test.mjs`
Expected: FAIL asserting `urls.includes("https://gtsol.vn/terms")` is false.

- [ ] **Step 3: Add `"/terms"` to `routes` in `app/sitemap.ts`**

Append `"/terms"` to the `routes` array in `app/sitemap.ts` (line 6).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test lib/sitemap.test.mjs`
Expected: PASS (1 test passing).

- [ ] **Step 5: Commit**

```bash
git add app/sitemap.ts lib/sitemap.test.mjs
git commit -m "feat(terms): include /terms route in sitemap"
```

---

### Task 3: Terms Page Component & Route (`components/terms/TermsContent.tsx`, `app/terms/page.tsx`)

**Files:**
- Create: `components/terms/TermsContent.tsx`
- Create: `app/terms/page.tsx`

**Interfaces:**
- Consumes:
  - `getTermsContent(lang)` from `@/lib/terms`
  - `CONTACT` from `@/lib/contact`
  - `useI18n()` from `@/lib/i18n`
  - `PageHero` from `@/components/ui/PageHero`
- Produces:
  - `export default function TermsContent(): JSX.Element` in `components/terms/TermsContent.tsx`
  - `export const metadata: Metadata` and `export default function TermsPage(): JSX.Element` in `app/terms/page.tsx`

- [ ] **Step 1: Create `components/terms/TermsContent.tsx`**

Build a `"use client"` component with:
- `PageHero` receiving `label={content.heroLabel}`, `title={content.heroTitle}`, `subtitle={content.heroSubtitle}` (no `image` prop, no extra pills).
- 5-point quick summary card (`bg-[#f6f3ea] border border-green-200 rounded-[2rem] clay-sm`) rendering numbered items `1..5`.
- 2-column responsive grid (`lg:grid-cols-12`):
  - Left `<aside className="lg:col-span-4 lg:sticky lg:top-24 ...">` sticky TOC linking to `#sec-${s.id}`, tracking `activeId` state on click and via `IntersectionObserver` (with graceful guard if `IntersectionObserver` is unavailable), highlighting the active item cleanly.
  - Right `<div className="lg:col-span-8 space-y-6">` rendering each `<article id={`sec-${s.id}`} className="scroll-mt-24 ...">` with badge `s.num`, `h2`/`h3` heading `s.title`, and paragraphs `s.body`.
- Bottom dark-green CTA card (`bg-green-950`) showing `CONTACT.email` (`mailto:`), `CONTACT.phone` (`tel:`), `content.officeAddress`, and a `<Link href="/contact">` button (`content.contactCta`).

- [ ] **Step 2: Create `app/terms/page.tsx`**

Export `metadata: Metadata` (`title: "Điều khoản sử dụng"`, `description: "Điều khoản sử dụng website gtsol.vn, thông tin tham khảo và yêu cầu tư vấn của GreenTech Solution."`) matching `app/about/page.tsx` and render `<TermsContent />`.

- [ ] **Step 3: Verify TypeScript/Next.js syntax & check references**

Run:
```bash
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test lib/terms.test.mjs lib/sitemap.test.mjs
```
If `node_modules` is installed in the environment, also run `npm run lint && npm run build`. (Note: in the current workspace `node_modules` is absent; install via `npm ci` before running Next lint/build if verifying full compilation.)

- [ ] **Step 4: Commit**

```bash
git add components/terms/TermsContent.tsx app/terms/page.tsx
git commit -m "feat(terms): add /terms page and TermsContent component"
```

---

### Task 4: Cleanup Temporary Brainstorm Artifacts

**Files:**
- Remove: `.superpowers/` (temporary visual companion session files from brainstorming)

- [ ] **Step 1: Remove temporary `.superpowers/` directory and verify clean git status**

Run:
```bash
rm -rf .superpowers && git status -sb
```
Expected: `.superpowers/` no longer appears as untracked; working tree only contains committed spec, plan, and implementation files.

---

## Self-Review Checklist
- **Spec coverage:** Hero (`PageHero`, no pills), 5-point summary, sticky TOC + 8 numbered clauses, VI/EN via `useI18n()` + `lib/terms.ts`, `CONTACT` reuse, `/contact` CTA, `app/sitemap.ts`, and `.superpowers/` cleanup are all mapped to Tasks 1–4.
- **Type consistency:** `TermsLang`, `TermsSection`, `TermsContent`, `getTermsContent`, `OFFICE_ADDRESS` match across `lib/terms.ts`, `lib/terms.test.mjs`, and `components/terms/TermsContent.tsx`.
- **Review Focus coverage:** All 5 edge cases have explicit tests or layout guarantees (`scroll-mt-24`) pinned in Tasks 1–3.
