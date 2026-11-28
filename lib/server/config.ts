export type Config = {
  databaseUrl: string;
  jwtSecret: string;
  production: boolean;
  s3: {
    endpoint: string;
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
    bucket: string;
    keyPrefix: string;
  };
  mediaPublicUrl: string;
  translateProvider: "googlefree" | "none";
};

type Env = Record<string, string | undefined>;

function placeholder(s: string): boolean {
  return s.trim().toLowerCase().startsWith("change-me");
}

function validAbsoluteHttpUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return (u.protocol === "http:" || u.protocol === "https:") && u.host !== "";
  } catch {
    return false;
  }
}

export function loadConfig(env: Env = process.env): Config {
  const get = (key: string, def = ""): string => env[key] || def;
  const c: Config = {
    databaseUrl: get("DATABASE_URL"),
    jwtSecret: get("JWT_SECRET"),
    production: env.APP_ENV === "production",
    s3: {
      endpoint: get("S3_ENDPOINT"),
      region: get("S3_REGION", "auto"),
      accessKeyId: get("S3_ACCESS_KEY_ID"),
      secretAccessKey: get("S3_SECRET_ACCESS_KEY"),
      bucket: get("S3_BUCKET", "greentech"),
      keyPrefix: get("S3_KEY_PREFIX"),
    },
    mediaPublicUrl: get("MEDIA_PUBLIC_URL").replace(/\/+$/, ""),
    translateProvider: get("TRANSLATE_PROVIDER", "googlefree") === "none" ? "none" : "googlefree",
  };
  if (!c.databaseUrl) throw new Error("DATABASE_URL is required");
  if (!c.jwtSecret) throw new Error("JWT_SECRET is required");
  if (c.production) {
    if (c.jwtSecret.length < 16 || placeholder(c.jwtSecret)) {
      throw new Error("JWT_SECRET must be at least 16 characters and not a change-me placeholder in production");
    }
    if (!c.s3.accessKeyId || placeholder(c.s3.accessKeyId)) {
      throw new Error("S3_ACCESS_KEY_ID is required in production and must not be a change-me placeholder");
    }
    if (c.s3.secretAccessKey.length < 10 || placeholder(c.s3.secretAccessKey)) {
      throw new Error("S3_SECRET_ACCESS_KEY must be at least 10 characters and not a change-me placeholder in production");
    }
    if (!c.s3.endpoint) throw new Error("S3_ENDPOINT is required in production");
    if (!env.S3_BUCKET) throw new Error("S3_BUCKET is required in production");
    if (c.s3.keyPrefix !== "" && !c.s3.keyPrefix.endsWith("/")) {
      throw new Error("S3_KEY_PREFIX must be empty or end with / in production");
    }
    if (!validAbsoluteHttpUrl(c.mediaPublicUrl)) {
      throw new Error("MEDIA_PUBLIC_URL must be an absolute http(s) URL in production");
    }
  }
  return c;
}

let cached: Config | undefined;

export function getConfig(): Config {
  return (cached ??= loadConfig());
}
