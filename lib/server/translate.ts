// Turns Vietnamese admin input into English behind a small interface (unofficial free Google endpoint by default).

export type TranslateResult = { out: string[]; error: Error | null };
export type Translator = {
  translate(texts: string[], from: string, to: string, signal?: AbortSignal): Promise<TranslateResult>;
};

const maxParallel = 3;
const maxBody = 1 << 20;
const requestTimeoutMs = 8000;
const defaultBaseUrl = "https://translate.googleapis.com/translate_a/single";

async function one(baseUrl: string, text: string, from: string, to: string, signal?: AbortSignal): Promise<string> {
  const query = new URLSearchParams({ client: "gtx", sl: from, tl: to, dt: "t" });
  const timeout = AbortSignal.timeout(requestTimeoutMs);
  let res: Response;
  try {
    res = await globalThis.fetch(baseUrl + "?" + query.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "Mozilla/5.0" },
      body: new URLSearchParams({ q: text }).toString(),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (e) {
    throw new Error("googlefree: " + (e instanceof Error ? e.message : String(e)));
  }
  if (res.status !== 200) {
    await res.body?.cancel().catch(() => {});
    throw new Error("googlefree: status " + res.status);
  }
  let body: string;
  try {
    body = await readCapped(res);
  } catch (e) {
    throw new Error("googlefree: " + (e instanceof Error ? e.message : String(e)));
  }
  return joinSegments(body);
}

// Reads at most maxBody bytes (like io.LimitReader).
async function readCapped(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < maxBody) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  await reader.cancel().catch(() => {});
  const buf = Buffer.concat(chunks).subarray(0, maxBody);
  return buf.toString("utf8");
}

// Reads [[["translated","original",...],...],...] and concatenates the translated parts.
function joinSegments(body: string): string {
  let top: unknown;
  try {
    top = JSON.parse(body);
  } catch {
    throw new Error("googlefree: unexpected response");
  }
  if (!Array.isArray(top) || top.length === 0) throw new Error("googlefree: unexpected response");
  const segments = top[0];
  if (!Array.isArray(segments) || !segments.every(Array.isArray)) throw new Error("googlefree: unexpected response shape");
  let out = "";
  for (const s of segments as unknown[][]) {
    if (s.length > 0 && typeof s[0] === "string") out += s[0];
  }
  if (out === "") throw new Error("googlefree: empty translation");
  return out;
}

export function newGoogleFree(baseUrl: string = defaultBaseUrl): Translator {
  return {
    async translate(texts, from, to, signal) {
      const out: string[] = new Array(texts.length).fill("");
      const errs: Error[] = [];
      let next = 0;
      const worker = async () => {
        for (;;) {
          const i = next++;
          if (i >= texts.length) return;
          if (texts[i].trim() === "") continue;
          try {
            out[i] = await one(baseUrl, texts[i], from, to, signal);
          } catch (e) {
            errs.push(e instanceof Error ? e : new Error(String(e)));
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(maxParallel, texts.length) }, worker));
      return { out, error: errs.length ? new AggregateError(errs, errs.map((e) => e.message).join("\n")) : null };
    },
  };
}

// "" and "googlefree" give the free Google endpoint, "none" gives null (translation disabled).
export function newTranslator(provider: string): Translator | null {
  switch (provider) {
    case "":
    case "googlefree":
      return newGoogleFree();
    case "none":
      return null;
  }
  throw new Error(`unknown TRANSLATE_PROVIDER "${provider}" (use googlefree or none)`);
}
