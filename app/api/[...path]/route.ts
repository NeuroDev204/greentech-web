import { fail, handle } from "../../../lib/server/http.ts";

const notFound = handle(async () => {
  throw fail("NOT_FOUND", "Không tìm thấy đường dẫn.");
});

// The catch-all's params are string[], which RouteCtx does not describe; this handler ignores them.
const respond = (req: Request) => notFound(req, { params: Promise.resolve({}) });

export const GET = respond;
export const POST = respond;
export const PUT = respond;
export const PATCH = respond;
export const DELETE = respond;
export const HEAD = respond;
export const OPTIONS = respond;
