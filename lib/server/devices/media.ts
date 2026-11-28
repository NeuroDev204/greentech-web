import { query } from "../db.ts";
import { deleteByUrl } from "../media.ts";
import { fromPG } from "../pgerr.ts";

// Whether any device row, trashed ones included, still points at url.
export async function imageInUse(url: string): Promise<boolean> {
  try {
    const r = await query("SELECT EXISTS (SELECT 1 FROM devices WHERE img_src = $1) AS used", [url]);
    return r.rows[0].used === true;
  } catch (e) {
    throw fromPG(e);
  }
}

// Removes an image nobody references any more. Best effort by design: it never throws
// (the user's operation already succeeded); failures are logged.
export async function discardImage(url: string): Promise<void> {
  if (url.trim() === "") return;
  try {
    if (await imageInUse(url)) return;
    await deleteByUrl(url);
  } catch (e) {
    console.error("discard image:", e);
  }
}
