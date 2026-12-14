import type { S3Client } from "@aws-sdk/client-s3";
import type { Hocuspocus } from "@hocuspocus/server";
import type { GraphQLSchema } from "grafast/graphql";
import { grafserv, type HonoGrafserv } from "grafserv/hono/v4";
import { Hono } from "hono";
import type { JWTVerifyGetKey } from "jose";
import { Pool } from "pg";
import { type PostGraphileInstance, postgraphile } from "postgraphile";
import {
  createJwtVerifier,
  InvalidTokenError,
  type JwtVerifier,
} from "./auth/jwt.js";
import { type CollabPool, createCollabServer } from "./collab/hocuspocus.js";
import { type AppConfig, loadConfig } from "./config.js";
import {
  type AppHonoEnv,
  buildPostGraphilePreset,
} from "./postgraphile.config.js";
import {
  createExtRoutes,
  type PresignGetObjectFn,
  type PresignPutObjectFn,
  type QueryablePool,
} from "./routes/ext.js";
import {
  createWebhookRoutes,
  dispatchPendingWebhooks,
} from "./routes/webhooks.js";
import {
  createWorkflowRoutes,
  matchWorkflowServiceToken,
} from "./routes/workflows.js";

export interface CreateAppDeps {
  config?: AppConfig | undefined;
  pool?: (Pool & QueryablePool) | QueryablePool | undefined;
  jwks?: JWTVerifyGetKey | undefined;
  jwtVerifier?: JwtVerifier | undefined;
  s3Client?: S3Client | undefined;
  presignFn?: PresignPutObjectFn | undefined;
  presignGetFn?: PresignGetObjectFn | undefined;
  now?: (() => number) | undefined;
  webhookFetchImpl?: typeof fetch | undefined;
  workflowFetchImpl?: typeof fetch | undefined;
  /** Optional pre-built GraphQL schema (used by tests to run Grafserv offline). */
  schema?: GraphQLSchema | PromiseLike<GraphQLSchema> | undefined;
  /** Optional pre-built HonoGrafserv instance. */
  grafservInstance?: HonoGrafserv | undefined;
  /** Optional pre-built Hocuspocus collab server instance. */
  collabServer?: Hocuspocus | undefined;
}

export interface CreatedApp {
  app: Hono<AppHonoEnv>;
  config: AppConfig;
  release: () => Promise<void>;
  collabServer: Hocuspocus;
}

const PUBLIC_HEALTH_PATHS = new Set<string>(["/healthz", "/readyz"]);

function isPgPool(pool: unknown): pool is Pool {
  return (
    pool !== null &&
    typeof pool === "object" &&
    "end" in pool &&
    typeof (pool as { end: unknown }).end === "function" &&
    "connect" in pool &&
    typeof (pool as { connect: unknown }).connect === "function"
  );
}

export async function createApp(deps: CreateAppDeps = {}): Promise<CreatedApp> {
  const config = deps.config ?? loadConfig();
  const ownsPool = deps.pool === undefined;
  const pool: QueryablePool =
    deps.pool ?? new Pool({ connectionString: config.databaseUrl });

  const verifier =
    deps.jwtVerifier ??
    createJwtVerifier({
      config,
      ...(deps.jwks !== undefined ? { jwks: deps.jwks } : {}),
    });

  const app = new Hono<AppHonoEnv>();

  // CRITICAL: Verify JWT before /graphql (Grafserv) and /ext/presign-upload,
  // skipping liveness/readiness probes so invalid tokens return HTTP 401 immediately.
  app.use("*", async (c, next) => {
    if (PUBLIC_HEALTH_PATHS.has(c.req.path)) {
      return next();
    }

    if (
      c.req.method === "POST" &&
      (c.req.path === "/ext/workflows/instances" ||
        /^\/ext\/workflows\/instances\/[^/]+\/signal$/.test(c.req.path)) &&
      matchWorkflowServiceToken(
        c.req.header("authorization"),
        config.workflowServiceToken,
      )
    ) {
      c.set("auth", {
        authenticated: true,
        role: "studio_director",
        sub: "service:windmill",
        groups: ["studio_director"],
      });
      return next();
    }

    try {
      const auth = await verifier.resolveFromHeaders((name) =>
        c.req.header(name),
      );
      c.set("auth", auth);
      return next();
    } catch (error) {
      if (error instanceof InvalidTokenError) {
        return c.json({ error: "invalid_token" }, 401);
      }
      return c.json({ error: "invalid_token" }, 401);
    }
  });

  const extRoutes = createExtRoutes({
    config,
    pool,
    s3Client: deps.s3Client,
    presignFn: deps.presignFn,
    presignGetFn: deps.presignGetFn,
    now: deps.now,
  });
  app.route("/", extRoutes);

  const webhookRoutes = createWebhookRoutes({
    config,
    pool,
    ...(deps.webhookFetchImpl ? { fetchImpl: deps.webhookFetchImpl } : {}),
  });
  app.route("/", webhookRoutes);

  const workflowRoutes = createWorkflowRoutes({
    config,
    ...(deps.workflowFetchImpl ? { fetchImpl: deps.workflowFetchImpl } : {}),
  });
  app.route("/", workflowRoutes);

  let webhookInterval: NodeJS.Timeout | undefined;
  if (config.webhookTargetUrl && config.nodeEnv !== "test") {
    webhookInterval = setInterval(async () => {
      try {
        await dispatchPendingWebhooks(pool, config, deps.webhookFetchImpl);
      } catch {
        // ignore background poll errors
      }
    }, config.webhookPollIntervalMs);
  }

  let pglInstance: PostGraphileInstance | undefined;
  let serv: HonoGrafserv;

  const preset = buildPostGraphilePreset({
    nodeEnv: config.nodeEnv,
    ...(isPgPool(pool) ? { pool } : { connectionString: config.databaseUrl }),
  });

  if (deps.grafservInstance) {
    serv = deps.grafservInstance;
  } else if (deps.schema) {
    serv = grafserv({ schema: deps.schema, preset });
  } else {
    pglInstance = postgraphile(preset);
    serv = pglInstance.createServ(grafserv);
  }

  await serv.ready();
  await serv.addTo(app as unknown as Hono);

  const collabServer =
    deps.collabServer ??
    createCollabServer({
      pool: pool as unknown as CollabPool,
      jwtVerifier: verifier,
      config,
    });

  async function release(): Promise<void> {
    if (webhookInterval) {
      clearInterval(webhookInterval);
    }
    collabServer.closeConnections();
    await collabServer.flushPendingStores();
    if (pglInstance) {
      await pglInstance.release();
    } else {
      await serv.release();
    }
    if (ownsPool && isPgPool(pool)) {
      await pool.end();
    }
  }

  return {
    app,
    config,
    release,
    collabServer,
  };
}
