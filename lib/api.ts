export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

const DEFAULT_TIMEOUT_MS = 15000;

export interface ApiErrorExtra {
  fields?: Record<string, string>;
  details?: Record<string, unknown>;
  requestId?: string;
}

/** Any failure of an API call: the server's coded error, or a client-side NETWORK_ERROR / TIMEOUT / BAD_RESPONSE (status 0 or the HTTP status). */
export class ApiError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;
  details: Record<string, unknown>;
  requestId?: string;

  constructor(status: number, code: string, message: string, extra: ApiErrorExtra = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = extra.fields ?? {};
    this.details = extra.details ?? {};
    this.requestId = extra.requestId;
  }
}

export interface ApiWarning {
  code: string;
  message: string;
}

export interface ApiResult<T> {
  data: T;
  message: string;
  warnings: ApiWarning[];
}

export type ApiInit = RequestInit & { timeoutMs?: number };

interface Envelope<T> {
  success?: boolean;
  message?: string;
  data?: T;
  warnings?: ApiWarning[];
  code?: string;
  fields?: Record<string, string>;
  details?: Record<string, unknown>;
  requestId?: string;
}

/** AbortSignal.any with a fallback for browsers that predate it (Chrome < 116, Safari < 17.4). */
function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any(signals);
  const controller = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      controller.abort(s.reason);
      break;
    }
    s.addEventListener("abort", () => controller.abort(s.reason), { once: true });
  }
  return controller.signal;
}

/**
 * Calls the API with cookies, a 15 s timeout and the coded error envelope. Failures throw ApiError;
 * an abort requested by the caller (init.signal) is rethrown untouched so stale requests can be ignored.
 */
export async function apiRequest<T = unknown>(path: string, init: ApiInit = {}): Promise<ApiResult<T>> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, signal: callerSignal, ...rest } = init;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = callerSignal ? anySignal([timeout, callerSignal]) : timeout;

  let res: Response;
  try {
    res = await fetch(API_BASE_URL + path, { cache: "no-store", ...rest, credentials: "include", signal });
  } catch (err) {
    if (callerSignal?.aborted) throw err;
    if (timeout.aborted) throw new ApiError(0, "TIMEOUT", "Máy chủ không phản hồi kịp, vui lòng thử lại.");
    throw new ApiError(0, "NETWORK_ERROR", "Không thể kết nối tới máy chủ");
  }

  let body: Envelope<T> | null = null;
  try {
    body = (await res.json()) as Envelope<T>;
  } catch {
    body = null;
  }
  if (body === null || typeof body !== "object") {
    throw new ApiError(res.status, "BAD_RESPONSE", "Máy chủ trả về dữ liệu không đọc được.");
  }
  if (!res.ok || body.success === false) {
    throw new ApiError(res.status, body.code || "HTTP_" + res.status, body.message || "Lỗi " + res.status, {
      fields: body.fields,
      details: body.details,
      requestId: body.requestId,
    });
  }
  return { data: (body.data ?? null) as T, message: body.message ?? "", warnings: body.warnings ?? [] };
}

/** Like apiRequest but resolves only the data (for callers that ignore warnings). */
export async function adminApi<T = unknown>(path: string, init?: ApiInit): Promise<T> {
  return (await apiRequest<T>(path, init)).data;
}
