import type { BatterySpecs, Device, InverterSpecs } from "./devices";

export function getDeviceDisplayName(device: Device, lang: "vi" | "en"): string {
  return lang === "vi" ? device.nameVi || device.nameEn : device.nameEn || device.nameVi;
}

export function getDeviceShortDesc(device: Device, lang: "vi" | "en"): string {
  return lang === "vi" ? device.shortDescVi || device.shortDescEn : device.shortDescEn || device.shortDescVi;
}

export function getDeviceDescription(device: Device, lang: "vi" | "en"): string {
  const fullDesc =
    lang === "vi"
      ? device.descriptionVi?.trim() || device.descriptionEn?.trim()
      : device.descriptionEn?.trim() || device.descriptionVi?.trim();
  return fullDesc || getDeviceShortDesc(device, lang);
}

export function getDeviceCategoryName(device: Device, lang: "vi" | "en"): string {
  const c = device.category;
  if (!c) return lang === "vi" ? "Khác" : "Other";
  return lang === "vi" ? c.nameVi || c.nameEn : c.nameEn || c.nameVi;
}

export function formatInverterSpecs(specs: InverterSpecs | null | undefined): string {
  if (!specs) return "";
  return [specs.inverterType, specs.phase, `${specs.powerKw} kW`].filter(Boolean).join(" · ");
}

export function formatBatterySpecs(specs: BatterySpecs | null | undefined): string {
  if (!specs) return "";
  const parts = [specs.batteryType, `${specs.capacityKwh} kWh`, `${specs.voltageV} V`];
  if (specs.dodPercent !== null) parts.push(`DoD ${specs.dodPercent}%`);
  return parts.filter(Boolean).join(" · ");
}
