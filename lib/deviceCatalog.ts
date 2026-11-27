import type { Device, DeviceCategory } from "./devices";

export type SortOrder = "default" | "price-asc" | "price-desc" | "name-asc";

export const OTHER_CATEGORY_ID = "__other__";

export interface CategoryOption {
  id: string;
  name: string;
  count: number;
}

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

export function getDeviceCategoryId(device: Device, categories: DeviceCategory[]): string {
  if (!device.category) return OTHER_CATEGORY_ID;
  const exists = categories.some((c) => c._id === device.category?._id);
  return exists ? device.category._id : OTHER_CATEGORY_ID;
}

export function getDeviceCategoryName(
  device: Device,
  categories: DeviceCategory[],
  lang: "vi" | "en"
): string {
  const id = getDeviceCategoryId(device, categories);
  if (id === OTHER_CATEGORY_ID) {
    return lang === "vi" ? "Khác" : "Other";
  }
  const cat = categories.find((c) => c._id === id);
  if (!cat) return lang === "vi" ? "Khác" : "Other";
  return lang === "vi" ? cat.nameVi || cat.nameEn : cat.nameEn || cat.nameVi;
}

export function getCategoryOptions(
  devices: Device[],
  categories: DeviceCategory[],
  lang: "vi" | "en"
): CategoryOption[] {
  const counts = new Map<string, number>();
  for (const d of devices) {
    const id = getDeviceCategoryId(d, categories);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  const options: CategoryOption[] = [];
  for (const c of categories) {
    const count = counts.get(c._id) ?? 0;
    if (count > 0) {
      options.push({
        id: c._id,
        name: lang === "vi" ? c.nameVi || c.nameEn : c.nameEn || c.nameVi,
        count,
      });
    }
  }

  const otherCount = counts.get(OTHER_CATEGORY_ID) ?? 0;
  if (otherCount > 0) {
    options.push({
      id: OTHER_CATEGORY_ID,
      name: lang === "vi" ? "Khác" : "Other",
      count: otherCount,
    });
  }

  return options;
}

export function filterAndSortDevices(
  devices: Device[],
  categories: DeviceCategory[],
  opts: { query: string; categoryId: string; sort: SortOrder; lang: "vi" | "en" }
): Device[] {
  const { categoryId, sort, lang } = opts;
  const q = opts.query.trim().toLowerCase();

  let list = devices.filter((d) => {
    if (categoryId !== "all" && getDeviceCategoryId(d, categories) !== categoryId) {
      return false;
    }
    if (!q) return true;
    const name = getDeviceDisplayName(d, lang).toLowerCase();
    const desc = getDeviceShortDesc(d, lang).toLowerCase();
    const cat = getDeviceCategoryName(d, categories, lang).toLowerCase();
    return name.includes(q) || desc.includes(q) || cat.includes(q);
  });

  if (sort === "price-asc") {
    list = [...list].sort((a, b) => {
      const aHas = a.price > 0;
      const bHas = b.price > 0;
      if (aHas && bHas) return a.price - b.price;
      if (aHas) return -1;
      if (bHas) return 1;
      return 0;
    });
  } else if (sort === "price-desc") {
    list = [...list].sort((a, b) => {
      const aHas = a.price > 0;
      const bHas = b.price > 0;
      if (aHas && bHas) return b.price - a.price;
      if (aHas) return -1;
      if (bHas) return 1;
      return 0;
    });
  } else if (sort === "name-asc") {
    list = [...list].sort((a, b) =>
      getDeviceDisplayName(a, lang).localeCompare(getDeviceDisplayName(b, lang), lang === "vi" ? "vi" : "en")
    );
  }

  return list;
}
