// Dev only: creates the local MinIO bucket with a public-read policy and permissive CORS.
// Never run against R2 (there the bucket, custom domain and CORS are set up in Cloudflare).
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutBucketPolicyCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const endpoint = process.env.S3_ENDPOINT ?? "";
let host = "";
try {
  host = new URL(endpoint).hostname;
} catch {}
if (host !== "localhost" && host !== "127.0.0.1") {
  console.error("dev-storage: S3_ENDPOINT must point at localhost or 127.0.0.1 (got " + JSON.stringify(endpoint) + "). Refusing to run.");
  process.exit(1);
}

const bucket = process.env.S3_BUCKET || "greentech";
const client = new S3Client({
  endpoint,
  region: process.env.S3_REGION || "us-east-1",
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
  },
  forcePathStyle: true,
  requestChecksumCalculation: "WHEN_REQUIRED",
});

try {
  await client.send(new HeadBucketCommand({ Bucket: bucket }));
  console.log("bucket exists:", bucket);
} catch {
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  console.log("bucket created:", bucket);
}

await client.send(
  new PutBucketPolicyCommand({
    Bucket: bucket,
    Policy: JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        { Effect: "Allow", Principal: { AWS: ["*"] }, Action: ["s3:GetObject"], Resource: [`arn:aws:s3:::${bucket}/*`] },
      ],
    }),
  }),
);
console.log("public-read policy set");

try {
  await client.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: {
        CORSRules: [{ AllowedOrigins: ["*"], AllowedMethods: ["GET", "PUT", "HEAD"], AllowedHeaders: ["*"], ExposeHeaders: ["ETag"] }],
      },
    }),
  );
  console.log("CORS set");
} catch (e) {
  // Some MinIO builds do not implement bucket CORS; they allow all origins by default.
  console.warn("CORS not set (" + (e?.name ?? e) + "); MinIO's default allows all origins.");
}
