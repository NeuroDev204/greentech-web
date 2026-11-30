// Display names of inverters and batteries: "Biến tần {Loại} {Hãng} {Công suất} {Mã}" (vi) and "{Type} Inverter {Brand} {Power} {Code}" (en).

// Leading words removed from a price-list name to find the model code (checked repeatedly, any order).
const codePrefixes = ["Solar inverter", "Biến tần", "Hòa lưới", "Hoà lưới", "Hybrid", "Offgrid", "Off-grid"];

// Same set as Go's unicode.IsSpace (JS \s differs: it has U+FEFF and lacks U+0085).
const spaceRun = /[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/;

function clean(s: string): string {
  return s.normalize("NFC").split(spaceRun).filter(Boolean).join(" ");
}

function typeKey(t: string): string {
  return clean(t).toLowerCase();
}

const ALL_IN_ONE_KEYS = ["hybrid tích hợp pin", "all-in-one", "all in one"];

export function typeVi(t: string): string {
  if (ALL_IN_ONE_KEYS.includes(typeKey(t))) return "Hybrid tích hợp pin";
  switch (typeKey(t)) {
    case "hòa lưới":
    case "hoà lưới":
    case "on-grid":
    case "ongrid":
      return "Hòa lưới";
    case "hybrid":
      return "Hybrid";
    case "off-grid":
    case "offgrid":
    case "độc lập":
      return "Độc lập";
  }
  return clean(t);
}

export function typeEn(t: string): string {
  if (ALL_IN_ONE_KEYS.includes(typeKey(t))) return "All-in-One Hybrid";
  switch (typeKey(t)) {
    case "hòa lưới":
    case "hoà lưới":
    case "on-grid":
    case "ongrid":
      return "On-grid";
    case "hybrid":
      return "Hybrid";
    case "off-grid":
    case "offgrid":
    case "độc lập":
      return "Off-grid";
  }
  return clean(t);
}

function join(...parts: string[]): string {
  return parts.map(clean).filter((p) => p !== "").join(" ");
}

export function compose(inverterType: string, brand: string, powerKw: number, code: string): { vi: string; en: string } {
  const p = String(powerKw);
  return {
    vi: join("Biến tần", typeVi(inverterType), brand, p.replaceAll(".", ",") + "kW", code),
    en: join(typeEn(inverterType) + " Inverter", brand, p + "kW", code),
  };
}

const enTypeMap: Record<string, string> = { "hòa lưới": "On-grid", "hoà lưới": "On-grid", hybrid: "Hybrid", "off-grid": "Off-grid", "hybrid tích hợp pin": "All-in-One Hybrid", "all-in-one": "All-in-One Hybrid" };
const enPhaseMap: Record<string, string> = {
  "1 pha": "1-phase",
  "3 pha": "3-phase",
  "3 pha áp thấp": "3-phase low-voltage",
  "3 pha áp cao": "3-phase high-voltage",
};

// The short description filled in when an admin leaves it empty: "{Loại} · {Pha} · {P} kW".
export function autoShortDesc(inverterType: string, phase: string, powerKw: number): [string, string] {
  const p = String(powerKw);
  const vi = `${inverterType} · ${phase} · ${p} kW`;
  const enType = enTypeMap[inverterType.toLowerCase()] ?? inverterType;
  const enPhase = enPhaseMap[phase.toLowerCase()] ?? phase;
  return [vi, `${enType} · ${enPhase} · ${p} kW`];
}

const decimalVi = (n: number) => String(n).replaceAll(".", ",");

export function composeBattery(capacityKwh: number, brand: string, code: string): { vi: string; en: string } {
  const c = String(capacityKwh);
  return {
    vi: join("Pin lưu trữ", brand, decimalVi(capacityKwh) + "kWh", code),
    en: join("Energy Storage Battery", brand, c + "kWh", code),
  };
}

// The short description filled in for a battery when the admin leaves it empty.
export function batteryShortDesc(batteryType: string, capacityKwh: number, voltageV: number): [string, string] {
  return [
    `${batteryType} · ${decimalVi(capacityKwh)} kWh · ${decimalVi(voltageV)} V`,
    `${batteryType} · ${capacityKwh} kWh · ${voltageV} V`,
  ];
}
