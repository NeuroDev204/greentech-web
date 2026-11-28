import { fromPG } from "./pgerr.ts";

export const INTERNAL_MESSAGE = "Đã xảy ra lỗi máy chủ. Vui lòng thử lại sau.";

const CODE_STATUS = {
  VALIDATION_FAILED: 400, INVALID_QUERY: 400, INVALID_ID: 400, INVALID_JSON: 400, BAD_REQUEST: 400,
  UNAUTHORIZED: 401, SESSION_EXPIRED: 401,
  NOT_FOUND: 404, DEVICE_NOT_FOUND: 404, CATEGORY_NOT_FOUND: 404,
  CATEGORY_DELETED: 409, CATEGORY_HAS_DEVICES: 409, CATEGORY_HAS_TRASHED_DEVICES: 409,
  CATEGORY_NAME_TAKEN: 409, NOT_IN_TRASH: 409, CONFLICT: 409,
  FILE_TOO_LARGE: 413, BODY_TOO_LARGE: 413,
  FILE_TYPE_NOT_ALLOWED: 415,
  TOO_MANY_ATTEMPTS: 429,
  MEDIA_UNAVAILABLE: 503, DB_TIMEOUT: 503,
  INTERNAL: 500,
} as const;

export type Code = keyof typeof CODE_STATUS;

export class AppError extends Error {
  status: number;
  code: Code;
  fields?: Record<string, string>;
  details?: Record<string, unknown>;

  constructor(status: number, code: Code, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }

  withFields(fields: Record<string, string>): this {
    this.fields = fields;
    return this;
  }

  withDetails(details: Record<string, unknown>): this {
    this.details = details;
    return this;
  }
}

// Builds an AppError whose status comes from the code table.
export function fail(code: Code, message: string): AppError {
  return new AppError(CODE_STATUS[code] ?? 500, code, message);
}

// Builds an AppError from a bare status; the code is the generic one for that status.
export function errStatus(status: number, message: string): AppError {
  let code: Code = "BAD_REQUEST";
  if (status === 401) code = "UNAUTHORIZED";
  else if (status === 404) code = "NOT_FOUND";
  else if (status === 409) code = "CONFLICT";
  else if (status >= 500) code = "INTERNAL";
  return new AppError(status, code, message);
}

// Collects per-field validation messages so every problem is reported at once.
export class FieldErrors {
  private fields: Record<string, string> = {};

  add(field: string, msg: string): void {
    if (!(field in this.fields)) this.fields[field] = msg;
  }

  err(): AppError | null {
    if (Object.keys(this.fields).length === 0) return null;
    return fail("VALIDATION_FAILED", "Dữ liệu chưa hợp lệ, vui lòng kiểm tra các ô được đánh dấu.").withFields({
      ...this.fields,
    });
  }
}

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

// Validates an id path value, returning it lowercased or throwing a 400 AppError.
export function parseUUID(s: string): string {
  if (!UUID_RE.test(s)) throw fail("INVALID_ID", "Mã định danh không hợp lệ.");
  return s.toLowerCase();
}

export type Warning = { code: string; message: string };

// Success envelope {success:true,message,data,warnings?}; undefined data becomes null.
export function json(status: number, message: string, data: unknown, warnings?: Warning[]): Response {
  const body: Record<string, unknown> = { success: true, message, data: data ?? null };
  if (warnings && warnings.length > 0) body.warnings = warnings;
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export type RouteCtx = { params: Promise<Record<string, string>> };

const REQUEST_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

function newRequestId(): string {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

function errorResponse(e: AppError, requestId: string): Response {
  const body: Record<string, unknown> = { success: false, code: e.code, message: e.message };
  if (e.fields && Object.keys(e.fields).length > 0) body.fields = e.fields;
  if (e.details && Object.keys(e.details).length > 0) body.details = e.details;
  body.requestId = requestId;
  return new Response(JSON.stringify(body), {
    status: e.status,
    headers: { "Content-Type": "application/json" },
  });
}

// Wraps a route handler: request id, error envelope, default no-store caching.
export function handle(
  fn: (req: Request, ctx: RouteCtx) => Promise<Response>,
): (req: Request, ctx: RouteCtx) => Promise<Response> {
  return async (req, ctx) => {
    const incoming = req.headers.get("x-request-id") ?? "";
    const requestId = REQUEST_ID_RE.test(incoming) ? incoming : newRequestId();
    let res: Response;
    try {
      res = await fn(req, ctx);
    } catch (err) {
      const mapped = fromPG(err);
      if (mapped instanceof AppError) {
        res = errorResponse(mapped, requestId);
      } else {
        console.error(`error: ${req.method} ${new URL(req.url).pathname} [${requestId}]:`, err);
        res = errorResponse(fail("INTERNAL", INTERNAL_MESSAGE), requestId);
      }
    }
    try {
      res.headers.set("X-Request-Id", requestId);
      if (!res.headers.has("Cache-Control")) res.headers.set("Cache-Control", "private, no-store");
      return res;
    } catch {
      // immutable headers (e.g. a redirect or fetched Response): copy
      const copy = new Response(res.body, res);
      copy.headers.set("X-Request-Id", requestId);
      if (!copy.headers.has("Cache-Control")) copy.headers.set("Cache-Control", "private, no-store");
      return copy;
    }
  };
}
