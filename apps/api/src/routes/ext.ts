import crypto from "node:crypto";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Hono } from "hono";
import type { RealmRole } from "../auth/jwt.js";
import type { AppConfig } from "../config.js";
import type { AppHonoEnv } from "../postgraphile.config.js";

const PRESIGN_EXPIRES_IN_SECONDS = 300;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTENT_TYPE_REGEX = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(\s*;.*)?$/i;

const MEDIA_KEY_REGEX =
  /^realm\/media\/(pages|attachments|comments|previews|avatars)\/[0-9a-fA-F-]{36}\/[a-zA-Z0-9._-]+$/;

const UPLOAD_ALLOWED_ROLES: ReadonlySet<RealmRole> = new Set<RealmRole>([
  "studio_artist",
  "studio_director",
  "studio_admin",
]);

export type MediaScope =
  | "page"
  | "attachment"
  | "comment"
  | "preview"
  | "avatar";

interface ScopeConfig {
  dir: string;
  maxBytes: number;
  allowedMimes?: ReadonlySet<string>;
}

const SCOPE_CONFIGS: Record<MediaScope, ScopeConfig> = {
  page: { dir: "pages", maxBytes: 26_214_400 }, // 25 MiB
  attachment: { dir: "attachments", maxBytes: 52_428_800 }, // 50 MiB
  comment: { dir: "comments", maxBytes: 26_214_400 }, // 25 MiB
  preview: { dir: "previews", maxBytes: 524_288_000 }, // 500 MiB
  avatar: {
    dir: "avatars",
    maxBytes: 5_242_880, // 5 MiB
    allowedMimes: new Set([
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/gif",
      "image/avif",
    ]),
  },
};

const FORBIDDEN_CONTENT_TYPES: ReadonlySet<string> = new Set([
  "text/html",
  "application/xhtml+xml",
]);

const SAFE_INLINE_EXTENSIONS: ReadonlySet<string> = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "avif",
  "pdf",
  "mp4",
  "webm",
  "mp3",
  "wav",
  "ogg",
]);

export function isSafeInlineKey(key: string): boolean {
  const parts = key.split(".");
  if (parts.length < 2) return false;
  const ext = parts.pop()?.toLowerCase() ?? "";
  return SAFE_INLINE_EXTENSIONS.has(ext);
}

export interface QueryablePool {
  query(text: string): Promise<unknown>;
}

export interface PresignUploadRequest {
  ownerId: string;
  scope: MediaScope;
  filename: string;
  contentType: string;
  byteSize: number;
}

export interface PresignUploadResponse {
  uploadUrl: string;
  objectKey: string;
  readUrl: string;
  expiresInSeconds: number;
  requiredHeaders: {
    "Content-Type": string;
  };
}

export type PresignPutObjectFn = (
  client: S3Client,
  command: PutObjectCommand,
  options: { expiresIn: number },
) => Promise<string>;

export type PresignGetObjectFn = (
  client: S3Client,
  command: GetObjectCommand,
  options: { expiresIn: number },
) => Promise<string>;

export interface ExtRouterDeps {
  config: AppConfig;
  pool: QueryablePool;
  s3Client?: S3Client | undefined;
  presignFn?: PresignPutObjectFn | undefined;
  presignGetFn?: PresignGetObjectFn | undefined;
  now?: (() => number) | undefined;
}

export function createR2S3Client(config: AppConfig): S3Client {
  return new S3Client({
    region: config.r2Region,
    endpoint: config.r2Endpoint,
    credentials: {
      accessKeyId: config.r2AccessKeyId,
      secretAccessKey: config.r2SecretAccessKey,
    },
    forcePathStyle: true,
  });
}

export function sanitizeUploadFilename(filename: string): string {
  const baseName = filename.split(/[/\\]/).pop() ?? "";
  const cleaned = baseName
    .replace(/\.\.+/g, ".")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._-]+|[._-]+$/g, "");

  if (cleaned.length === 0) {
    return "file";
  }
  return cleaned.slice(0, 128);
}

function validatePresignBody(body: unknown):
  | {
      ok: true;
      value: {
        ownerId: string;
        scope: MediaScope;
        filename: string;
        contentType: string;
        byteSize: number;
      };
    }
  | { ok: false; details: string[] } {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, details: ["Request body must be a JSON object"] };
  }

  const record = body as Record<string, unknown>;
  const details: string[] = [];

  const scope = record.scope as MediaScope;
  if (!scope || !SCOPE_CONFIGS[scope]) {
    details.push(
      `scope must be one of: ${Object.keys(SCOPE_CONFIGS).join(", ")}`,
    );
  }

  const ownerId = record.ownerId;
  if (typeof ownerId !== "string" || !UUID_REGEX.test(ownerId)) {
    details.push("ownerId must be a valid UUID string");
  }

  const filename = record.filename;
  if (
    typeof filename !== "string" ||
    filename.trim().length === 0 ||
    filename.length > 255
  ) {
    details.push("filename must be a non-empty string up to 255 characters");
  }

  const contentType = record.contentType;
  let normalizedMime = "";
  if (
    typeof contentType !== "string" ||
    contentType.trim().length === 0 ||
    contentType.length > 255 ||
    !CONTENT_TYPE_REGEX.test(contentType.trim())
  ) {
    details.push("contentType must be a valid MIME media type");
  } else {
    normalizedMime =
      contentType.trim().split(";")[0]?.trim().toLowerCase() ?? "";
    if (FORBIDDEN_CONTENT_TYPES.has(normalizedMime)) {
      details.push(`contentType "${contentType}" is forbidden`);
    }
  }

  const scopeConfig = scope ? SCOPE_CONFIGS[scope] : undefined;
  if (scopeConfig?.allowedMimes && normalizedMime) {
    if (!scopeConfig.allowedMimes.has(normalizedMime)) {
      details.push(
        `contentType "${contentType}" is not allowed for scope "${scope}" (raster images only: png, jpeg, webp, gif, avif)`,
      );
    }
  }

  const maxBytes = scopeConfig?.maxBytes ?? 524_288_000;
  const byteSize = record.byteSize;
  if (
    typeof byteSize !== "number" ||
    !Number.isInteger(byteSize) ||
    byteSize < 1 ||
    byteSize > maxBytes
  ) {
    details.push(`byteSize must be an integer between 1 and ${maxBytes}`);
  }

  if (details.length > 0) {
    return { ok: false, details };
  }

  return {
    ok: true,
    value: {
      ownerId: (ownerId as string).toLowerCase(),
      scope,
      filename: (filename as string).trim(),
      contentType: (contentType as string).trim(),
      byteSize: byteSize as number,
    },
  };
}

export function createExtRoutes(deps: ExtRouterDeps): Hono<AppHonoEnv> {
  const routes = new Hono<AppHonoEnv>();
  const s3Client = deps.s3Client ?? createR2S3Client(deps.config);
  const presign =
    deps.presignFn ?? ((client, cmd, opts) => getSignedUrl(client, cmd, opts));
  const presignGet =
    deps.presignGetFn ??
    ((client, cmd, opts) => getSignedUrl(client, cmd, opts));
  const now = deps.now ?? Date.now;

  routes.get("/healthz", (c) => {
    return c.json({ status: "ok" }, 200);
  });

  routes.get("/readyz", async (c) => {
    try {
      await deps.pool.query("SELECT 1");
      return c.json({ status: "ready" }, 200);
    } catch {
      return c.json({ status: "not_ready" }, 503);
    }
  });

  routes.post("/ext/presign-upload", async (c) => {
    const auth = c.get("auth");
    if (!auth?.authenticated) {
      return c.json({ error: "unauthorized" }, 401);
    }
    if (!UPLOAD_ALLOWED_ROLES.has(auth.role)) {
      return c.json({ error: "forbidden" }, 403);
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json(
        {
          error: "validation_error",
          details: ["Request body must be valid JSON"],
        },
        400,
      );
    }

    const validation = validatePresignBody(rawBody);
    if (!validation.ok) {
      return c.json(
        { error: "validation_error", details: validation.details },
        400,
      );
    }

    const { ownerId, scope, filename, contentType, byteSize } =
      validation.value;
    const scopeConfig = SCOPE_CONFIGS[scope];
    const safeFilename = sanitizeUploadFilename(filename);
    const uuid8 = crypto.randomUUID().slice(0, 8);
    const objectKey = `realm/media/${scopeConfig.dir}/${ownerId}/${now()}-${uuid8}-${safeFilename}`;

    const command = new PutObjectCommand({
      Bucket: deps.config.r2Bucket,
      Key: objectKey,
      ContentType: contentType,
      ContentLength: byteSize,
    });

    const uploadUrl = await presign(s3Client, command, {
      expiresIn: PRESIGN_EXPIRES_IN_SECONDS,
    });

    const readUrl = `/ext/media?key=${encodeURIComponent(objectKey)}`;

    const response: PresignUploadResponse = {
      uploadUrl,
      objectKey,
      readUrl,
      expiresInSeconds: PRESIGN_EXPIRES_IN_SECONDS,
      requiredHeaders: {
        "Content-Type": contentType,
      },
    };

    return c.json(response, 200);
  });

  routes.get("/ext/media", async (c) => {
    const auth = c.get("auth");
    if (!auth?.authenticated) {
      return c.json({ error: "unauthorized" }, 401);
    }

    const key = c.req.query("key");
    if (!key || !MEDIA_KEY_REGEX.test(key) || key.includes("..")) {
      return c.json(
        {
          error: "invalid_key",
          details: ["Key must be a valid realm/media object key"],
        },
        400,
      );
    }

    const safeInline = isSafeInlineKey(key);
    const command = new GetObjectCommand({
      Bucket: deps.config.r2Bucket,
      Key: key,
      ResponseContentDisposition: safeInline ? "inline" : "attachment",
    });

    const downloadUrl = await presignGet(s3Client, command, {
      expiresIn: PRESIGN_EXPIRES_IN_SECONDS,
    });

    c.header("Cache-Control", "private, max-age=240");

    if (c.req.query("redirect") === "false") {
      return c.json({ readUrl: downloadUrl }, 200);
    }

    return c.redirect(downloadUrl, 302);
  });

  return routes;
}
