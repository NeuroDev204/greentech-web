export { API_BASE_URL } from "./api";

export type EnStatus = "ok" | "failed";

export interface DeviceCategory {
  _id: string;
  nameVi: string;
  nameEn: string;
  enStatus?: EnStatus;
  deviceCount?: number;
  createdAt?: string;
}

/** One category chip: how many live devices match the current text filter. */
export interface FacetCategory {
  _id: string;
  nameVi: string;
  nameEn: string;
  count: number;
}

export interface DevicePage {
  items: Device[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  facets: { categories: FacetCategory[] };
}

export interface Device {
  _id: string;
  nameVi: string;
  nameEn: string;
  price: number;
  shortDescVi: string;
  shortDescEn: string;
  descriptionVi: string;
  descriptionEn: string;
  imgSrc: string;
  enStatus?: EnStatus;
  category: DeviceCategory | null;
  createdAt: string;
}

export function formatPrice(price: number, lang: "vi" | "en"): string {
  if (!price || price <= 0) {
    return lang === "vi" ? "Liên hệ báo giá" : "Contact for quote";
  }
  const digits = Math.round(price).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${digits} ₫`;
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
