import { getConfig } from "../config.ts";
import { newTranslator, type Translator } from "../translate.ts";

export const TRANSLATION_FAILED_MSG = "Đã lưu, nhưng chưa dịch được sang tiếng Anh. Bấm \"Dịch lại\" để thử lại.";
const TRANSLATE_TIMEOUT_MS = 8000;

let override: { tr: Translator | null } | undefined;
let configured: { tr: Translator | null } | undefined;

// Tests inject a fake (or null to disable translation); undefined restores the configured one.
export function setTranslator(tr: Translator | null | undefined): void {
  override = tr === undefined ? undefined : { tr };
}

function current(): Translator | null {
  if (override) return override.tr;
  return (configured ??= { tr: newTranslator(getConfig().translateProvider) }).tr;
}

// Translates Vietnamese texts to English; failed is true when a non-blank text has no English result.
export async function translateFields(vi: string[]): Promise<{ en: string[]; failed: boolean }> {
  let en: string[] = vi.map(() => "");
  const tr = current();
  if (tr) {
    try {
      const { out, error } = await tr.translate(vi, "vi", "en", AbortSignal.timeout(TRANSLATE_TIMEOUT_MS));
      if (error) console.error("translate:", error.message);
      if (out.length === vi.length) en = [...out];
    } catch (e) {
      console.error("translate:", e);
    }
  }
  return { en, failed: enStatus(vi, en) === "failed" };
}

// "failed" when some Vietnamese text has no English counterpart, else "ok".
export function enStatus(vi: string[], en: string[]): "ok" | "failed" {
  return vi.some((v, i) => v.trim() !== "" && (en[i] ?? "").trim() === "") ? "failed" : "ok";
}

export function translationWarnings(failed: boolean) {
  return failed ? [{ code: "TRANSLATION_FAILED", message: TRANSLATION_FAILED_MSG }] : undefined;
}
