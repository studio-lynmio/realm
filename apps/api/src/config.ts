export type NodeEnv = "development" | "test" | "production";
export type AuthMode = "dev" | "oidc";

export interface AppConfig {
  port: number;
  nodeEnv: NodeEnv;
  databaseUrl: string;
  authMode: AuthMode;
  oidcIssuer: string;
  oidcAudience: string;
  oidcJwksUri: string;
  r2Endpoint: string;
  r2Bucket: string;
  r2AccessKeyId: string;
  r2SecretAccessKey: string;
  r2Region: string;
  r2PublicBaseUrl?: string | undefined;
  webhookTargetUrl?: string | undefined;
  webhookSigningSecret?: string | undefined;
  webhookPollIntervalMs: number;
  workflowEngineUrl: string;
  workflowServiceToken?: string | undefined;
}

function parseNodeEnv(raw: string | undefined): NodeEnv {
  if (raw === "production" || raw === "test" || raw === "development") {
    return raw;
  }
  return "development";
}

function parsePort(raw: string | undefined): number {
  if (!raw) {
    return 4001;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
    throw new Error(`Invalid PORT value: "${raw}"`);
  }
  return parsed;
}

function parseAuthMode(raw: string | undefined, nodeEnv: NodeEnv): AuthMode {
  const mode = raw ?? (nodeEnv === "production" ? "oidc" : "dev");
  if (mode !== "dev" && mode !== "oidc") {
    throw new Error(
      `Invalid AUTH_MODE value: "${mode}" (expected "dev" or "oidc")`,
    );
  }
  if (nodeEnv === "production" && mode === "dev") {
    throw new Error("AUTH_MODE=dev is forbidden when NODE_ENV=production");
  }
  return mode;
}

function deriveJwksUri(
  explicitJwksUri: string | undefined,
  issuer: string,
): string {
  if (explicitJwksUri && explicitJwksUri.trim().length > 0) {
    return explicitJwksUri.trim();
  }
  const normalizedIssuer = issuer.replace(/\/+$/, "");
  return `${normalizedIssuer}/jwks/`;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = parseNodeEnv(env.NODE_ENV);
  const authMode = parseAuthMode(env.AUTH_MODE, nodeEnv);
  const port = parsePort(env.PORT);

  const oidcIssuer =
    env.OIDC_ISSUER?.trim() || "http://127.0.0.1:9000/application/o/realm/";
  const oidcAudience = env.OIDC_AUDIENCE?.trim() || "realm";
  const oidcJwksUri = deriveJwksUri(env.OIDC_JWKS_URI, oidcIssuer);

  const databaseUrl =
    env.DATABASE_URL?.trim() ||
    "postgres://realm:realm_local_dev_only@127.0.0.1:5432/realm_dev";

  const r2Endpoint =
    env.R2_ENDPOINT?.trim() || "https://example.r2.cloudflarestorage.com";
  const r2Bucket = env.R2_BUCKET?.trim() || "realm-local-dev";
  const r2AccessKeyId = env.R2_ACCESS_KEY_ID?.trim() || "local_dev_access_key";
  const r2SecretAccessKey =
    env.R2_SECRET_ACCESS_KEY?.trim() || "local_dev_secret_key";
  const r2Region = env.R2_REGION?.trim() || "auto";
  const r2PublicBaseUrl = env.R2_PUBLIC_BASE_URL?.trim() || undefined;

  const webhookTargetUrl = env.WEBHOOK_TARGET_URL?.trim() || undefined;
  const webhookSigningSecret = env.WEBHOOK_SIGNING_SECRET?.trim() || undefined;
  const parsedPollInterval = env.WEBHOOK_POLL_INTERVAL_MS
    ? Number.parseInt(env.WEBHOOK_POLL_INTERVAL_MS, 10)
    : 3000;
  const webhookPollIntervalMs =
    Number.isInteger(parsedPollInterval) && parsedPollInterval > 0
      ? parsedPollInterval
      : 3000;

  return {
    port,
    nodeEnv,
    databaseUrl,
    authMode,
    oidcIssuer,
    oidcAudience,
    oidcJwksUri,
    r2Endpoint,
    r2Bucket,
    r2AccessKeyId,
    r2SecretAccessKey,
    r2Region,
    ...(r2PublicBaseUrl ? { r2PublicBaseUrl } : {}),
    ...(webhookTargetUrl ? { webhookTargetUrl } : {}),
    ...(webhookSigningSecret ? { webhookSigningSecret } : {}),
    webhookPollIntervalMs,
    workflowEngineUrl: (
      env.WORKFLOW_ENGINE_URL?.trim() || "http://127.0.0.1:8001"
    ).replace(/\/+$/, ""),
    ...(env.WORKFLOW_SERVICE_TOKEN?.trim()
      ? { workflowServiceToken: env.WORKFLOW_SERVICE_TOKEN.trim() }
      : {}),
  };
}
