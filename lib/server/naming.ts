// Display names of inverters: "Biến tần {Loại} {Hãng} {Công suất} {Mã}" (vi) and "{Type} Inverter {Brand} {Power} {Code}" (en).

// Leading words removed from a price-list name to find the model code (checked repeatedly, any order).
const codePrefixes = ["Solar inverter", "Biến tần", "Hòa lưới", "Hoà lưới", "Hybrid", "Offgrid", "Off-grid"];

// Same set as Go's unicode.IsSpace (JS \s differs: it has U+FEFF and lacks U+0085).
const spaceRun = /[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/;

function clean(s: string): string {
  return s.normalize("NFC").split(spaceRun).filter(Boolean).join(" ");
}

// Removes p from the start of s (case-insensitive) when it is followed by a space or the end.
function cutWordPrefix(s: string, p: string): string | null {
  const rs = Array.from(s);
  const rp = Array.from(p);
  if (rp.length === 0 || rs.length < rp.length) return null;
  if (rs.slice(0, rp.length).join("").toLowerCase() !== p.toLowerCase()) return null;
  if (rs.length > rp.length && rs[rp.length] !== " ") return null;
  return rs.slice(rp.length).join("").trim();
}

export function deriveModelCode(brand: string, sourceName: string): string {
  const src = clean(sourceName);
  const cands = [...codePrefixes, clean(brand)];
  let s = src;
  for (let changed = true; changed; ) {
    changed = false;
    for (const p of cands) {
      const rest = cutWordPrefix(s, p.normalize("NFC"));
      if (rest !== null) {
        s = rest;
        changed = true;
      }
    }
  }
  return s === "" ? src : s;
}

function typeKey(t: string): string {
  return clean(t).toLowerCase();
}

export function typeVi(t: string): string {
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
