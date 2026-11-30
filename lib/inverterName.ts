/** Vietnamese label of an inverter type ("Off-grid" is shown as "Độc lập"), same rules as the API. */
export function inverterTypeVi(t: string): string {
  const k = t.trim().toLowerCase();
  if (["hybrid tích hợp pin", "all-in-one", "all in one"].includes(k)) return "Hybrid tích hợp pin";
  if (["hòa lưới", "hoà lưới", "on-grid", "ongrid"].includes(k)) return "Hòa lưới";
  if (k === "hybrid") return "Hybrid";
  if (["off-grid", "offgrid", "độc lập"].includes(k)) return "Độc lập";
  return t.trim();
}

/**
 * Preview of the name the API composes: "Biến tần {Loại} {Hãng} {Công suất} {Mã}".
 * Parts that are not filled in (or a power that is not a number) are left out.
 */
export function composeInverterName(type: string, brand: string, power: string, code: string): string {
  const p = Number(power.trim().replace(",", "."));
  const powerText = power.trim() && Number.isFinite(p) && p > 0 ? String(p).replace(".", ",") + "kW" : "";
  return ["Biến tần", inverterTypeVi(type), brand, powerText, code]
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .join(" ");
}

/** Preview of the battery name the API composes: "Pin lưu trữ {Hãng} {Dung lượng}kWh {Mã}". */
export function composeBatteryName(brand: string, capacity: string, code: string): string {
  const c = Number(capacity.trim().replace(",", "."));
  const capText = capacity.trim() && Number.isFinite(c) && c > 0 ? String(c).replace(".", ",") + "kWh" : "";
  return ["Pin lưu trữ", brand, capText, code]
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .join(" ");
}
