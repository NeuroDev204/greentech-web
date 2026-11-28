import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { newGoogleFree, newTranslator } from "./translate.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function stub(handler) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const form = new URLSearchParams(String(init.body ?? ""));
    const call = { url: new URL(url), init, q: form.get("q") };
    calls.push(call);
    return handler(call);
  };
  return calls;
}
const ok = (s) => new Response(s, { status: 200 });
const g = () => newGoogleFree("http://stub.test/translate_a/single");

test("joins segments and shapes the request", async () => {
  const calls = stub(() => ok('[[["Solar ","Pin ",null],["inverter","biến tần",null]],null,"vi"]'));
  const { out, error } = await g().translate(["Pin biến tần"], "vi", "en");
  assert.equal(error, null);
  assert.deepEqual(out, ["Solar inverter"]);
  const c = calls[0];
  assert.equal(c.init.method, "POST");
  assert.equal(c.url.searchParams.get("sl"), "vi");
  assert.equal(c.url.searchParams.get("tl"), "en");
  assert.equal(c.url.searchParams.get("client"), "gtx");
  assert.equal(c.url.searchParams.get("dt"), "t");
  assert.equal(c.q, "Pin biến tần");
  assert.equal(c.init.headers["User-Agent"], "Mozilla/5.0");
  assert.equal(c.init.headers["Content-Type"], "application/x-www-form-urlencoded");
});

test("keeps newlines", async () => {
  stub(() => ok('[[["Line one\\n","x",null],["Line two","y",null]],null,"vi"]'));
  const { out, error } = await g().translate(["a\nb"], "vi", "en");
  assert.equal(error, null);
  assert.equal(out[0], "Line one\nLine two");
});

test("skips blank texts", async () => {
  const calls = stub(() => ok('[[["ok","a",null]],null,"vi"]'));
  const { out, error } = await g().translate(["", "a", "  "], "vi", "en");
  assert.equal(error, null);
  assert.deepEqual(out, ["", "ok", ""]);
  assert.equal(calls.length, 1);
});

test("bad responses give an error and an empty entry", async () => {
  const cases = {
    forbidden: () => new Response("blocked", { status: 403 }),
    html: () => ok("<html>captcha</html>"),
    "wrong shape": () => ok("{}"),
    "wrong inner shape": () => ok('["x"]'),
    "empty translation": () => ok("[[]]"),
    hang: ({ init }) =>
      new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason))),
  };
  for (const [name, h] of Object.entries(cases)) {
    stub(h);
    const start = Date.now();
    const { out, error } = await g().translate(["a"], "vi", "en", AbortSignal.timeout(150));
    assert.ok(error, name);
    assert.equal(out[0], "", name);
    assert.ok(Date.now() - start < 1000, name);
  }
});

test("partial results keep the good entries", async () => {
  stub(({ q }) => (q === "bad" ? new Response("no", { status: 500 }) : ok('[[["ok-en","x",null]],null,"vi"]')));
  const { out, error } = await g().translate(["good", "bad"], "vi", "en");
  assert.ok(error);
  assert.deepEqual(out, ["ok-en", ""]);
});

test("at most 3 requests at once", async () => {
  let active = 0;
  let peak = 0;
  stub(async () => {
    peak = Math.max(peak, ++active);
    await new Promise((r) => setTimeout(r, 20));
    active--;
    return ok('[[["x","a",null]],null,"vi"]');
  });
  const texts = Array.from({ length: 8 }, (_, i) => "t" + i);
  const { out, error } = await g().translate(texts, "vi", "en");
  assert.equal(error, null);
  assert.equal(out.length, 8);
  assert.equal(peak, 3);
});

test("newTranslator picks the provider", () => {
  assert.ok(newTranslator(""));
  assert.ok(newTranslator("googlefree"));
  assert.equal(newTranslator("none"), null);
  assert.throws(() => newTranslator("bogus"), /unknown TRANSLATE_PROVIDER/);
});
