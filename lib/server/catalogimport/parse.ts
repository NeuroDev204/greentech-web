// Parses and validates Excel inverter price lists (port of internal/catalogimport/parse.go).
import ExcelJS from "exceljs";
import { AppError, fail } from "../http.ts";

export const MAX_FILE_BYTES = 4 << 20; // 4 MB
export const MAX_ROWS = 2000;
const ZERO = BigInt(0);
const TEN = BigInt(10);
const MAX_COST_PRICE = BigInt(1_000_000_000_000);

export const colSTT = "STT";
export const colBrand = "Hãng";
export const colName = "Tên sản phẩm";
export const colPower = "Công suất (kW)";
export const colPhase = "Pha";
export const colType = "Loại inverter";
export const colCost = "Giá nhập (VNĐ)";
// Optional: when present and filled, it overrides the model code derived from the product name.
export const colCode = "Mã";

const requiredHeaders = [colSTT, colBrand, colName, colPower, colPhase, colType, colCost];

const reCommaThousands = /^\d{1,3}(,\d{3})+$/;
const reDotThousands = /^\d{1,3}(\.\d{3})+$/;
const reDecimal = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;

export type Row = {
  line: number;
  brand: string;
  name: string;
  phase: string;
  type: string;
  powerKw: number;
  costPrice: number;
  code: string;
  hasCode: boolean;
};

export type RowError = { line: number; column: string; message: string };

export type ParseResult = { rows: Row[]; errors: RowError[]; totalRows: number };

// Same set as Go's unicode.IsSpace.
const SPACE = "\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const trimRe = new RegExp(`^[${SPACE}]+|[${SPACE}]+$`, "g");
const trim = (s: string): string => s.replace(trimRe, "");

function fileError(msg: string): AppError {
  return fail("VALIDATION_FAILED", msg).withFields({ file: msg });
}

function headerError(missing: string[]): AppError {
  return fileError("Thiếu cột bắt buộc: " + missing.join(", "));
}

// Text of a cell the way a raw-value reader would give it: numbers keep their numeric text, formulas their cached result.
function cellText(v: ExcelJS.CellValue | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  if (v instanceof Date) return String(v.getTime() / 86400000 + 25569); // Excel serial date
  const o = v as unknown as Record<string, unknown>;
  if (Array.isArray(o.richText)) return o.richText.map((p: any) => String(p?.text ?? "")).join("");
  if ("result" in o || "formula" in o || "sharedFormula" in o) return cellText(o.result as ExcelJS.CellValue);
  if ("error" in o) return String(o.error ?? "");
  if ("text" in o) return cellText(o.text as ExcelJS.CellValue); // hyperlink
  return "";
}

// Reads the first sheet. Row numbers are Excel lines (1-based); empty rows are absent.
async function readSheet(buf: Buffer): Promise<{ header: string[]; rows: Iterable<[number, string[]]> }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as any);
  } catch {
    throw fileError("Không đọc được tệp Excel (.xlsx).");
  }
  const ws = wb.worksheets[0];
  if (!ws) throw fileError("Tệp Excel không có trang tính nào.");
  const unreadable = () => fileError("Không đọc được dữ liệu từ trang tính đầu tiên.");
  const rows = new Map<number, string[]>();
  try {
    ws.eachRow({ includeEmpty: false }, (row, n) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: false }, (cell, col) => {
        if (cell.isMerged && cell.master !== cell) return;
        cells[col - 1] = cellText(cell.value);
      });
      rows.set(n, cells);
    });
  } catch {
    throw unreadable();
  }
  return { header: rows.get(1) ?? [], rows: [...rows].filter(([n]) => n > 1) };
}

export async function parse(buf: Buffer): Promise<ParseResult> {
  const sheet = await readSheet(buf);
  const colIdx = new Map<string, number>();
  sheet.header.forEach((h, idx) => {
    const name = trim(h ?? "");
    if (name !== "" && !colIdx.has(name)) colIdx.set(name, idx);
  });
  const missing = requiredHeaders.filter((h) => !colIdx.has(h));
  if (missing.length > 0) throw headerError(missing);

  const parsed: Row[] = [];
  let rowErrs: RowError[] = [];
  let totalRows = 0;
  const at = (raw: string[], col: string): string => {
    const i = colIdx.get(col);
    return i === undefined ? "" : trim(raw[i] ?? "");
  };

  for (const [line, raw] of sheet.rows) {
    if (raw.every((c) => trim(c ?? "") === "")) continue;
    totalRows++;
    if (totalRows > MAX_ROWS) {
      throw fail("VALIDATION_FAILED", `Tệp vượt quá giới hạn ${MAX_ROWS} dòng dữ liệu.`).withFields({ file: `Tối đa ${MAX_ROWS} dòng dữ liệu.` });
    }
    const brand = at(raw, colBrand);
    const name = at(raw, colName);
    const phase = at(raw, colPhase);
    const itype = at(raw, colType);
    const powerRaw = at(raw, colPower);
    const costRaw = at(raw, colCost);
    const code = at(raw, colCode);

    let valid = true;
    const bad = (column: string, message: string) => {
      rowErrs.push({ line, column, message });
      valid = false;
    };
    if (brand === "") bad(colBrand, "Thiếu tên hãng.");
    if (name === "") bad(colName, "Thiếu tên sản phẩm.");
    if (phase === "") bad(colPhase, "Thiếu thông tin pha.");
    if (itype === "") bad(colType, "Thiếu loại inverter.");

    const powerKw = parsePower(powerRaw);
    if (powerKw === null) bad(colPower, "Công suất phải là số lớn hơn 0 (tối thiểu 0.01 kW).");

    let costPrice = 0;
    if (costRaw === "") {
      bad(colCost, "Thiếu giá nhập.");
    } else {
      const c = parseCostPrice(costRaw);
      if (c === null) bad(colCost, "Giá nhập phải là số nguyên từ 0 đến 1.000.000.000.000.");
      else costPrice = c;
    }

    if (valid) {
      parsed.push({ line, brand, name, phase, type: itype, powerKw: powerKw as number, costPrice, code, hasCode: code !== "" });
    }
  }

  // Duplicate (brand, name) keys within the same file: every line of the group is an error.
  const seen = new Map<string, number[]>();
  for (const r of parsed) {
    const k = duplicateKey(r.brand, r.name);
    const lines = seen.get(k);
    if (lines) lines.push(r.line);
    else seen.set(k, [r.line]);
  }
  const dupLines = new Set<number>();
  for (const lines of seen.values()) {
    if (lines.length <= 1) continue;
    lines.forEach((l) => dupLines.add(l));
    const msg = `Trùng hãng và tên sản phẩm trong cùng tệp (các dòng: ${lines.join(", ")}).`;
    for (const l of lines) rowErrs.push({ line: l, column: colName, message: msg });
  }
  const rows = dupLines.size > 0 ? parsed.filter((r) => !dupLines.has(r.line)) : parsed;
  rowErrs = rowErrs.sort((a, b) => a.line - b.line);
  return { rows, errors: rowErrs, totalRows };
}

export function parsePower(raw: string): number | null {
  let s = trim(raw);
  if (s === "") return null;
  if (s.includes(",") && !s.includes(".")) s = s.replaceAll(",", ".");
  else if (s.includes(",") && s.includes(".")) s = s.replaceAll(",", "");
  if (!reDecimal.test(s) || !/\d/.test(s)) return null;
  const v = Number(s);
  if (!Number.isFinite(v) || v < 0.01 || v > 999999.99) return null;
  return Math.round(v * 100) / 100;
}

export function parseCostPrice(raw: string): number | null {
  let s = trim(raw).replaceAll(" ", "").replaceAll("\u00a0", "");
  if (s === "") return null;
  if (reCommaThousands.test(s)) s = s.replaceAll(",", "");
  else if (reDotThousands.test(s)) s = s.replaceAll(".", "");
  const n = exactInteger(s);
  if (n === null || n < ZERO || n > MAX_COST_PRICE) return null;
  return Number(n);
}

// The integer value of a decimal literal (optional fraction and exponent), or null when it is not a whole number.
function exactInteger(s: string): bigint | null {
  const m = reDecimal.exec(s);
  if (!m) return null;
  const [, sign, intPart, fracPart = "", expPart = "0"] = m;
  if (intPart === "" && fracPart === "") return null;
  const exp = Number(expPart);
  if (!Number.isFinite(exp) || Math.abs(exp) > 400) return null;
  const digits = (intPart + fracPart).replace(/^0+(?=\d)/, "");
  const scale = exp - fracPart.length;
  let v = BigInt(digits);
  if (scale >= 0) {
    if (v !== ZERO && digits.length + scale > 40) return TEN ** BigInt(40); // far over the maximum; no need to build it
    v *= TEN ** BigInt(scale);
  } else {
    const p = TEN ** BigInt(-scale);
    if (v % p !== ZERO) return null;
    v /= p;
  }
  return sign === "-" ? -v : v;
}

// Mirrors PostgreSQL lower(f_unaccent(name)) for in-memory matching.
export function normalizeBrandKey(s: string): string {
  return s.replaceAll("đ", "d").replaceAll("Đ", "d").normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
}

function duplicateKey(brand: string, name: string): string {
  return normalizeBrandKey(brand) + "\u0000" + name.toLowerCase();
}
