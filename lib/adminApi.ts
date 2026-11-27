import { API_BASE_URL } from "@/lib/devices";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Authenticated JSON/multipart call to the API; throws ApiError with the API's message. */
export async function adminApi<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { cache: "no-store", ...init, credentials: "include" });
  } catch {
    throw new ApiError(0, "Không thể kết nối tới máy chủ");
  }
  let json: { success?: boolean; message?: string; data?: T } | null = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok || json?.success === false) {
    throw new ApiError(res.status, json?.message || `Lỗi ${res.status}`);
  }
  return (json?.data ?? null) as T;
}

export const SESSION_MSG = "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.";
