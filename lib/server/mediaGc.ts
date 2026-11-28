import { deleteByUrl, listKeys } from "./media.ts";
import { referencedImageUrls } from "./devices/trash.ts";

// Only these folders are ever scanned; deleteByUrl refuses anything else as well.
const FOLDER_PREFIXES = ["devices/", "products/"];

export type StoredObject = { key: string; url: string; lastModified: Date };

export type GcDeps = {
  now?: Date;
  log?: (line: string) => void;
  list?: (prefix: string) => Promise<StoredObject[]>;
  referenced?: () => Promise<string[]>;
  remove?: (url: string) => Promise<void>;
};

// Parses a Go style duration such as 1h, 30m, 90s or 1h30m (ms, s, m, h units); "0" means none.
export function parseDuration(s: string): number {
  if (s === "0") return 0;
  const unit: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 };
  if (!/^(\d+(\.\d+)?(ms|s|m|h))+$/.test(s)) throw new Error(`invalid duration "${s}" (use e.g. 1h, 30m, 90s)`);
  let total = 0;
  for (const [, n, u] of s.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/g)) total += Number(n) * unit[u];
  return total;
}

// Objects no URL in refs points at. References are matched by object key as well as by full URL, so
// changing MEDIA_PUBLIC_URL later never makes live images look orphaned.
export function findOrphans(objs: StoredObject[], refs: Iterable<string>, now: Date, minAgeMs: number): StoredObject[] {
  const urls = new Set<string>();
  const keys = new Set<string>();
  for (const u of refs) {
    urls.add(u);
    for (const f of FOLDER_PREFIXES) {
      const i = u.lastIndexOf("/" + f);
      if (i >= 0) keys.add(u.slice(i + 1));
    }
  }
  return objs.filter((o) => {
    if (urls.has(o.url) || keys.has(o.key)) return false;
    if (minAgeMs > 0 && now.getTime() - o.lastModified.getTime() < minAgeMs) return false;
    return true;
  });
}

// Lists (and with del, removes) unreferenced images. The referenced-URL query runs before anything is
// deleted and its failure aborts the run, so a database error can never turn into mass deletion.
export async function runMediaGc(
  opts: { delete: boolean; minAgeMs: number },
  deps: GcDeps = {},
): Promise<{ orphans: number; deleted: number }> {
  const log = deps.log ?? console.log;
  const list = deps.list ?? listKeys;
  const referenced = deps.referenced ?? referencedImageUrls;
  const remove = deps.remove ?? deleteByUrl;
  const now = deps.now ?? new Date();

  const refs = await referenced();
  const objs: StoredObject[] = [];
  for (const prefix of FOLDER_PREFIXES) objs.push(...(await list(prefix)));
  const orphans = findOrphans(
    objs.filter((o) => FOLDER_PREFIXES.some((p) => o.key.startsWith(p))),
    refs,
    now,
    opts.minAgeMs,
  );
  let deleted = 0;
  for (const o of orphans) {
    log(`ORPHAN ${o.key} ${o.lastModified.toISOString()}`);
    if (!opts.delete) continue;
    try {
      await remove(o.url);
      deleted++;
    } catch (e) {
      console.error(`delete ${o.key}:`, e);
    }
  }
  log(`orphans=${orphans.length} deleted=${deleted}`);
  return { orphans: orphans.length, deleted };
}
