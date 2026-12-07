import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Hono } from "hono";
import type { RealmRole } from "../auth/jwt.js";
import type { AppConfig } from "../config.js";
import type { AppHonoEnv } from "../postgraphile.config.js";

const MAX_UPLOAD_BYTES = 524_288_000; // 500 MiB
const PRESIGN_EXPIRES_IN_SECONDS = 300;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTENT_TYPE_REGEX = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(\s*;.*)?$/i;

const UPLOAD_ALLOWED_ROLES: ReadonlySet<RealmRole> = new Set<RealmRole>([
  "studio_artist",
  "studio_director",
  "studio_admin",
]);

export interface QueryablePool {
  query(text: string): Promise<unknown>;
}

export interface PresignUploadRequest {
  assetId: string;
  filename: string;
  contentType: string;
  byteSize: number;
}

export interface PresignUploadResponse {
  uploadUrl: string;
  objectKey: string;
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

export interface ExtRouterDeps {
  config: AppConfig;
  pool: QueryablePool;
  s3Client?: S3Client | undefined;
  presignFn?: PresignPutObjectFn | undefined;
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

function validatePresignBody(
  body: unknown,
):
  | { ok: true; value: PresignUploadRequest }
  | { ok: false; details: string[] } {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, details: ["Request body must be a JSON object"] };
  }

  const record = body as Record<string, unknown>;
  const details: string[] = [];

  const assetId = record.assetId;
  if (typeof assetId !== "string" || !UUID_REGEX.test(assetId)) {
    details.push("assetId must be a valid UUID string");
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
  if (
    typeof contentType !== "string" ||
    contentType.trim().length === 0 ||
    contentType.length > 255 ||
    !CONTENT_TYPE_REGEX.test(contentType.trim())
  ) {
    details.push("contentType must be a valid MIME media type");
  }

  const byteSize = record.byteSize;
  if (
    typeof byteSize !== "number" ||
    !Number.isInteger(byteSize) ||
    byteSize < 1 ||
    byteSize > MAX_UPLOAD_BYTES
  ) {
    details.push(
      `byteSize must be an integer between 1 and ${MAX_UPLOAD_BYTES}`,
    );
  }

  if (details.length > 0) {
    return { ok: false, details };
  }

  return {
    ok: true,
    value: {
      assetId: (assetId as string).toLowerCase(),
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
    if (!auth || !auth.authenticated) {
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

    const { assetId, filename, contentType, byteSize } = validation.value;
    const safeFilename = sanitizeUploadFilename(filename);
    const objectKey = `assets/${assetId}/${now()}-${safeFilename}`;

    const command = new PutObjectCommand({
      Bucket: deps.config.r2Bucket,
      Key: objectKey,
      ContentType: contentType,
      ContentLength: byteSize,
    });

    const uploadUrl = await presign(s3Client, command, {
      expiresIn: PRESIGN_EXPIRES_IN_SECONDS,
    });

    const response: PresignUploadResponse = {
      uploadUrl,
      objectKey,
      expiresInSeconds: PRESIGN_EXPIRES_IN_SECONDS,
      requiredHeaders: {
        "Content-Type": contentType,
      },
    };

    return c.json(response, 200);
  });

  return routes;
}
