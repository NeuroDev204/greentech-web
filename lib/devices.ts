export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

export interface DeviceCategory {
  _id: string;
  nameVi: string;
  nameEn: string;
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
