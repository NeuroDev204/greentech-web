const MAX_SIDE = 1600;
const SKIP_BELOW = 1 << 20; // small files are uploaded untouched

/**
 * Downscale a picked image in the browser so big phone photos fit the upload limit.
 * Keeps PNG (transparency) as PNG and everything else as JPEG. Never throws: if the
 * browser cannot decode or encode the file, the original is returned unchanged.
 */
export async function resizeImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") return file;
  try {
    const bmp = await createImageBitmap(file);
    const longest = Math.max(bmp.width, bmp.height);
    if (longest <= MAX_SIDE && file.size <= SKIP_BELOW) {
      bmp.close();
      return file;
    }
    const k = Math.min(1, MAX_SIDE / longest);
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const png = file.type === "image/png";
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, png ? "image/png" : "image/jpeg", 0.9));
    if (!blob || blob.size >= file.size) return file.size > SKIP_BELOW && blob ? new File([blob], rename(file.name, png), { type: blob.type }) : file;
    return new File([blob], rename(file.name, png), { type: blob.type });
  } catch {
    return file;
  }
}

function rename(name: string, png: boolean): string {
  return (name.replace(/\.[^.]+$/, "") || "image") + (png ? ".png" : ".jpg");
}
