import { getUser } from "./auth.ts";
import type { User } from "./users.ts";

export const GUEST_CACHE_CONTROL = "public, max-age=0, must-revalidate";
export const GUEST_CDN_CACHE_CONTROL = "max-age=60, stale-while-revalidate=86400";
export const PRIVATE_CACHE_CONTROL = "private, no-store";

export type Viewer = { admin: User | null; cacheable: boolean };

// admin data needs admin=1 AND a valid session; only a URL without any admin param is guest-cacheable,
// so a CDN entry can never hold (or be served in place of) an admin response.
export async function viewerFor(req: Request): Promise<Viewer> {
  const params = new URL(req.url).searchParams;
  const cacheable = !params.has("admin");
  const admin = params.get("admin") === "1" ? await getUser(req) : null;
  return { admin, cacheable };
}

export function withCache(res: Response, cacheable: boolean): Response {
  if (cacheable) {
    res.headers.set("Cache-Control", GUEST_CACHE_CONTROL);
    res.headers.set("Vercel-CDN-Cache-Control", GUEST_CDN_CACHE_CONTROL);
  } else {
    res.headers.set("Cache-Control", PRIVATE_CACHE_CONTROL);
  }
  return res;
}
