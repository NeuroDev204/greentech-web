export { API_BASE_URL } from "./api";

export type EnStatus = "ok" | "failed";

export interface DeviceCategory {
  _id: string;
  nameVi: string;
  nameEn: string;
  enStatus?: EnStatus;
  specType?: string;
  markup?: number; // percent of cost price, admin only
  deviceCount?: number;
  createdAt?: string;
}

export interface BrandRef {
  _id: string;
  name: string;
}

export interface Brand extends BrandRef {
  deviceCount: number;
}

export interface InverterSpecs {
  powerKw: number;
  phase: string;
  inverterType: string;
}

/** One category chip: how many live devices match the current text filter. */
export interface FacetCategory {
  _id: string;
  nameVi: string;
  nameEn: string;
  count: number;
}

export interface FacetBrand {
  _id: string;
  name: string;
  count: number;
}

export interface FacetValue {
  value: string;
  count: number;
}

export interface DeviceFacets {
  categories: FacetCategory[];
  brands?: FacetBrand[];
  types?: FacetValue[];
  phases?: FacetValue[];
}

export interface DevicePage {
  items: Device[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  facets: DeviceFacets;
}

export interface Device {
  _id: string;
  nameVi: string;
  nameEn: string;
  price: number;
  /** Admin-only purchase price; absent on public responses. */
  costPrice?: number | null;
  shortDescVi: string;
  shortDescEn: string;
  descriptionVi: string;
  descriptionEn: string;
  imgSrc: string;
  enStatus?: EnStatus;
  category: DeviceCategory | null;
  brand?: BrandRef | null;
  specs?: InverterSpecs | null;
  /** "Mã" of a composed inverter name; empty for other devices. */
  modelCode?: string;
  createdAt: string;
}

export interface ImportRowError {
  line: number;
  column: string;
  message: string;
}

export interface ImportPriceChange {
  line: number;
  brand: string;
  name: string;
  oldCostPrice: number | null;
  newCostPrice: number;
  oldSalePrice: number | null;
  newSalePrice: number;
}

export interface ImportReport {
  totalRows: number;
  created: number;
  updated: number;
  unchanged: number;
  missing: number;
  inTrash: number;
  errors: ImportRowError[];
  priceChanges: ImportPriceChange[];
  createdIds?: string[];
}

export function formatVnd(amount: number): string {
  const digits = Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${digits} ₫`;
}

export function formatCostPrice(costPrice: number | null | undefined): string {
  if (costPrice === null || costPrice === undefined) return "—";
  return formatVnd(costPrice);
}

export function formatPrice(price: number, lang: "vi" | "en"): string {
  if (!price || price <= 0) {
    return lang === "vi" ? "Liên hệ báo giá" : "Contact for quote";
  }
  return formatVnd(price);
}

/** A device in the trash (GET /devices/trash). */
export interface TrashDevice extends Device {
  deletedAt: string;
  /** Its category is also in the trash, so it cannot be restored yet. */
  categoryDeleted: boolean;
}

/** A category in the trash (GET /device-categories/trash). */
export interface TrashCategory extends DeviceCategory {
  deletedAt: string;
  /** Devices (in any state) that still point at it; purging is blocked while > 0. */
  trashedDeviceCount: number;
}

export interface TrashPage {
  items: TrashDevice[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
