import { fail, handle } from "../../../lib/server/http.ts";

const notFound = handle(async () => {
  throw fail("NOT_FOUND", "Không tìm thấy đường dẫn.");
});

export const GET = notFound;
export const POST = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;
export const HEAD = notFound;
export const OPTIONS = notFound;
