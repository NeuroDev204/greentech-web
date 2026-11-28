import { ApiError, apiRequest } from "./api.ts";

/** Uploads an image straight to object storage through a presigned URL and returns its public URL. */
export async function uploadImage(
  file: File,
  folder: "devices" | "products",
  putTimeoutMs = 60000, // test-only override
): Promise<string> {
  const { data } = await apiRequest<{ uploadUrl: string; publicUrl: string }>("/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ folder, filename: file.name, contentType: file.type, size: file.size }),
  });
  const unavailable = () => new ApiError(0, "MEDIA_UNAVAILABLE", "Kho ảnh tạm thời không phản hồi, vui lòng thử lại.");
  let res: Response;
  try {
    res = await fetch(data.uploadUrl, {
      method: "PUT",
      body: file,
      headers: { "Content-Type": file.type },
      signal: AbortSignal.timeout(putTimeoutMs),
    });
  } catch {
    throw unavailable();
  }
  if (!res.ok) throw unavailable();
  return data.publicUrl;
}
