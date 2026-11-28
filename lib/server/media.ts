import { randomBytes } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getConfig, type Config } from "./config.ts";
import { FieldErrors, fail } from "./http.ts";

export const MAX_FILE_SIZE = 5 << 20;
const MAX_NAME_LEN = 100;
const PRESIGN_EXPIRES_SECONDS = 600;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
export type Folder = "devices" | "products";
const FOLDERS: readonly string[] = ["devices", "products"];

// Tests inject a config (and optionally a client) here; production reads getConfig() lazily.
let override: { config?: Config; client?: S3Client } = {};
let cachedClient: { endpoint: string; client: S3Client } | undefined;

export function configureMedia(o: { config?: Config; client?: S3Client } = {}): void {
  override = o;
  cachedClient = undefined;
}

const cfg = (): Config => override.config ?? getConfig();

function s3(): S3Client {
  if (override.client) return override.client;
  const { s3: c } = cfg();
  if (!cachedClient || cachedClient.endpoint !== c.endpoint) {
    cachedClient = {
      endpoint: c.endpoint,
      client: new S3Client({
        endpoint: c.endpoint || undefined,
        region: c.region,
        credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
        // MinIO needs path-style (http://host:9000/bucket/key); R2 accepts it too.
        forcePathStyle: true,
        // Newer SDKs add CRC32 checksums to PUTs and presigned URLs; R2 and MinIO reject the presigned form.
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      }),
    };
  }
  return cachedClient.client;
}

// Strips directories and replaces unsafe characters.
export function safeName(original: string): string {
  const parts = original.replaceAll("\\", "/").replace(/\/+$/, "").split("/");
  let name = parts[parts.length - 1] || ".";
  name = name.replace(/[^A-Za-z0-9._-]/g, "-");
  if (name.length > MAX_NAME_LEN) {
    const dot = name.lastIndexOf(".");
    let ext = dot > 0 ? name.slice(dot) : "";
    if (ext.length > 10) ext = "";
    name = name.slice(0, MAX_NAME_LEN - ext.length) + ext;
  }
  return name;
}

// folder/<unix ms>-<8 random hex>-<safe name>
export function objectKey(folder: string, original: string, now: Date): string {
  return `${folder}/${now.getTime()}-${randomBytes(4).toString("hex")}-${safeName(original)}`;
}

// MEDIA_PUBLIC_URL/<S3_KEY_PREFIX><key>
export function publicUrl(key: string): string {
  const c = cfg();
  // An empty base would yield relative URLs that look like ours; refuse instead.
  if (!c.mediaPublicUrl) throw new Error("MEDIA_PUBLIC_URL is not configured");
  return `${c.mediaPublicUrl}/${c.s3.keyPrefix}${key.replace(/^\/+/, "")}`;
}

// The object key of a URL this store produced; null for other hosts, folders or path tricks.
export function keyFromUrl(url: string, folder?: Folder): string | null {
  if (!cfg().mediaPublicUrl) return null;
  const prefix = publicUrl("");
  if (!url.startsWith(prefix)) return null;
  const key = url.slice(prefix.length);
  if (key === "" || key.includes("..")) return null;
  if (folder && (!key.startsWith(folder + "/") || key === folder + "/")) return null;
  return key;
}

// Image type from magic bytes; null when it is not one of the four allowed formats.
export function sniffImageType(b: Uint8Array): string | null {
  const at = (i: number, s: string) => s.split("").every((ch, k) => b[i + k] === ch.charCodeAt(0));
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && at(1, "PNG") && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return "image/png";
  }
  if (b.length >= 6 && (at(0, "GIF87a") || at(0, "GIF89a"))) return "image/gif";
  if (b.length >= 12 && at(0, "RIFF") && at(8, "WEBP")) return "image/webp";
  return null;
}

export async function presignUpload(p: {
  folder: string;
  filename: string;
  contentType: string;
  size: number;
}): Promise<{ uploadUrl: string; publicUrl: string; key: string }> {
  if (!FOLDERS.includes(p.folder)) throw fail("BAD_REQUEST", "Thư mục tải lên không hợp lệ.");
  if (!ALLOWED_TYPES.has(p.contentType)) throw fail("FILE_TYPE_NOT_ALLOWED", "Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc GIF.");
  if (!Number.isInteger(p.size) || p.size <= 0) throw fail("BAD_REQUEST", "Ảnh không được rỗng.");
  if (p.size > MAX_FILE_SIZE) throw fail("FILE_TOO_LARGE", "Ảnh vượt quá 5 MB.");
  const c = cfg();
  const key = objectKey(p.folder, p.filename, new Date());
  const uploadUrl = await getSignedUrl(
    s3(),
    new PutObjectCommand({
      Bucket: c.s3.bucket,
      Key: c.s3.keyPrefix + key,
      ContentType: p.contentType,
      ContentLength: p.size,
    }),
    // content-type must be a signed header, or a client could PUT text/html under an image URL.
    { expiresIn: PRESIGN_EXPIRES_SECONDS, signableHeaders: new Set(["content-type"]) },
  );
  return { uploadUrl, publicUrl: publicUrl(key), key };
}

function isNotFound(e: unknown): boolean {
  const x = e as { name?: string; $metadata?: { httpStatusCode?: number } };
  return x?.$metadata?.httpStatusCode === 404 || x?.name === "NotFound" || x?.name === "NoSuchKey";
}

async function removeKey(key: string): Promise<void> {
  const c = cfg();
  await s3().send(new DeleteObjectCommand({ Bucket: c.s3.bucket, Key: c.s3.keyPrefix + key }));
}

// Best-effort removal of a rejected object: a failed delete is logged and never replaces the domain error.
async function discard(key: string): Promise<void> {
  try {
    await removeKey(key);
  } catch (e) {
    console.error(`media discard ${key}:`, e);
  }
}

// Logs the underlying storage error (it would otherwise be lost) and returns the user-facing 503.
function mediaUnavailable(op: string, key: string, err: unknown): Error {
  console.error(`media ${op} ${key}:`, err);
  return fail("MEDIA_UNAVAILABLE", "Kho ảnh tạm thời không phản hồi, vui lòng thử lại.");
}

function invalidImage(): Error {
  const f = new FieldErrors();
  f.add("image", "Ảnh tải lên không hợp lệ, vui lòng chọn lại ảnh.");
  return f.err()!;
}

// Confirms the URL points at an object we stored in folder/ and that it is a small, real image.
// Bad objects of ours (too large, wrong content) are deleted before the error is thrown.
export async function verifyUploaded(url: string, folder: Folder): Promise<void> {
  const key = keyFromUrl(url, folder);
  if (!key) throw invalidImage();
  const c = cfg();
  const Key = c.s3.keyPrefix + key;
  let size: number;
  let storedType: string;
  try {
    const head = await s3().send(new HeadObjectCommand({ Bucket: c.s3.bucket, Key }));
    size = head.ContentLength ?? 0;
    storedType = (head.ContentType ?? "").split(";")[0].trim().toLowerCase();
  } catch (e) {
    if (isNotFound(e)) throw invalidImage();
    throw mediaUnavailable("head", Key, e);
  }
  if (size > MAX_FILE_SIZE) {
    await discard(key);
    throw fail("FILE_TOO_LARGE", "Ảnh vượt quá 5 MB.");
  }
  if (!ALLOWED_TYPES.has(storedType)) {
    await discard(key);
    throw fail("FILE_TYPE_NOT_ALLOWED", "Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc GIF.");
  }
  let head: Uint8Array;
  try {
    const obj = await s3().send(new GetObjectCommand({ Bucket: c.s3.bucket, Key, Range: "bytes=0-511" }));
    head = (await obj.Body?.transformToByteArray()) ?? new Uint8Array();
  } catch (e) {
    if (isNotFound(e)) throw invalidImage();
    throw mediaUnavailable("get", Key, e);
  }
  if (sniffImageType(head) !== storedType) {
    await discard(key);
    throw fail("FILE_TYPE_NOT_ALLOWED", "Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc GIF.");
  }
}

// Removes the object behind one of our image URLs; anything else is ignored.
export async function deleteByUrl(url: string): Promise<void> {
  const key = FOLDERS.map((f) => keyFromUrl(url, f as Folder)).find((k) => k !== null);
  if (!key) return;
  await removeKey(key);
}

export async function listKeys(prefix: string): Promise<{ key: string; url: string; lastModified: Date }[]> {
  const c = cfg();
  const out: { key: string; url: string; lastModified: Date }[] = [];
  let token: string | undefined;
  do {
    const res = await s3().send(
      new ListObjectsV2Command({ Bucket: c.s3.bucket, Prefix: c.s3.keyPrefix + prefix, ContinuationToken: token }),
    );
    for (const o of res.Contents ?? []) {
      if (!o.Key) continue;
      const key = o.Key.slice(c.s3.keyPrefix.length);
      out.push({ key, url: publicUrl(key), lastModified: o.LastModified ?? new Date(0) });
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return out;
}
