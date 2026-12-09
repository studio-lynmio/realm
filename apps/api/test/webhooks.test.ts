import crypto from "node:crypto";
import { lambda, makeGrafastSchema } from "grafast";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { type CreatedApp, createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import {
  dispatchPendingWebhooks,
  type QueryablePool,
} from "../src/routes/webhooks.js";

function createOfflineSchema() {
  return makeGrafastSchema({
    typeDefs: /* GraphQL */ `
      type Query {
        ping: String!
      }
    `,
    objects: {
      Query: {
        plans: {
          ping() {
            return lambda(null, () => "pong");
          },
        },
      },
    },
  });
}

describe("Webhook Outbox Dispatcher & Routes", () => {
  const issuer = "https://auth.studio.lynmio.local/application/o/realm/";
  const audience = "realm";

  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  const appsToRelease: CreatedApp[] = [];

  beforeAll(async () => {
    const pair = await generateKeyPair("RS256");
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    publicJwk.kid = "webhook-test-key";
    publicJwk.use = "sig";
    publicJwk.alg = "RS256";
    jwks = createLocalJWKSet({ keys: [publicJwk] });
  });

  afterEach(async () => {
    while (appsToRelease.length > 0) {
      const app = appsToRelease.pop();
      if (app) {
        await app.release();
      }
    }
  });

  async function issueToken(claims: {
    sub?: string;
    groups?: string[];
  }): Promise<string> {
    const token = new SignJWT({
      groups: claims.groups ?? ["studio_admin"],
    })
      .setProtectedHeader({ alg: "RS256", kid: "webhook-test-key" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(claims.sub ?? "admin-user")
      .setIssuedAt()
      .setExpirationTime("2h");
    return token.sign(privateKey);
  }

  describe("dispatchPendingWebhooks unit tests", () => {
    it("returns zero when webhookTargetUrl is not configured", async () => {
      const pool: QueryablePool = {
        query: vi.fn(),
      };
      const config = loadConfig({
        NODE_ENV: "test",
      });
      delete config.webhookTargetUrl;

      const result = await dispatchPendingWebhooks(pool, config);
      expect(result).toEqual({ dispatched: 0, succeeded: 0, failed: 0 });
      expect(pool.query).not.toHaveBeenCalled();
    });

    it("claims pending events, signs body, posts to target, and marks delivered on 200", async () => {
      const mockRows = [
        {
          id: "evt-1",
          event_type: "task.completed",
          entity_id: "tsk-1",
          payload: { taskId: "tsk-1", code: "TSK-001" },
          attempts: 1,
          created_at: new Date("2026-12-10T00:00:00Z"),
        },
      ];

      const queries: { text: string; values?: unknown[] | undefined }[] = [];
      const pool: QueryablePool = {
        query: vi
          .fn()
          .mockImplementation(async (text: string, values?: unknown[]) => {
            queries.push({ text, values });
            if (text.includes("WITH claimed AS")) {
              return { rows: mockRows, rowCount: 1 };
            }
            return { rows: [], rowCount: 1 };
          }),
      };

      const config = loadConfig({
        NODE_ENV: "test",
        WEBHOOK_TARGET_URL: "https://events.example.com/realm-webhook",
        WEBHOOK_SIGNING_SECRET: "test-secret-1234",
      });

      let capturedRequest:
        | { url: string; headers: Headers; body: string }
        | undefined;
      const fetchImpl = vi
        .fn()
        .mockImplementation(async (url: string, init: RequestInit) => {
          capturedRequest = {
            url,
            headers: new Headers(init.headers as Record<string, string>),
            body: init.body as string,
          };
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        });

      const result = await dispatchPendingWebhooks(
        pool,
        config,
        fetchImpl as unknown as typeof fetch,
      );

      expect(result).toEqual({ dispatched: 1, succeeded: 1, failed: 0 });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(capturedRequest?.url).toBe(
        "https://events.example.com/realm-webhook",
      );

      // Verify JSON payload
      const parsedBody = JSON.parse(capturedRequest?.body ?? "{}");
      expect(parsedBody).toEqual({
        event: "task.completed",
        entityId: "tsk-1",
        payload: { taskId: "tsk-1", code: "TSK-001" },
        timestamp: "2026-12-10T00:00:00.000Z",
      });

      // Verify HMAC-SHA256 signature
      const expectedSignature = crypto
        .createHmac("sha256", "test-secret-1234")
        .update(capturedRequest?.body ?? "")
        .digest("hex");
      expect(capturedRequest?.headers.get("X-Realm-Signature")).toBe(
        `sha256=${expectedSignature}`,
      );

      // Verify delivered update
      const updateQuery = queries.find((q) =>
        q.text.includes("status = 'delivered'"),
      );
      expect(updateQuery).toBeDefined();
      expect(updateQuery?.values).toEqual(["evt-1"]);
    });

    it("handles failure with exponential backoff retry when attempts < 5", async () => {
      const mockRows = [
        {
          id: "evt-2",
          event_type: "task.failed",
          entity_id: "tsk-2",
          payload: { taskId: "tsk-2" },
          attempts: 2,
          created_at: new Date("2026-12-10T00:00:00Z"),
        },
      ];

      const queries: { text: string; values?: unknown[] | undefined }[] = [];
      const pool: QueryablePool = {
        query: vi
          .fn()
          .mockImplementation(async (text: string, values?: unknown[]) => {
            queries.push({ text, values });
            if (text.includes("WITH claimed AS")) {
              return { rows: mockRows, rowCount: 1 };
            }
            return { rows: [], rowCount: 1 };
          }),
      };

      const config = loadConfig({
        NODE_ENV: "test",
        WEBHOOK_TARGET_URL: "https://events.example.com/webhook",
      });

      const fetchImpl = vi
        .fn()
        .mockRejectedValue(new Error("Connection refused"));

      const result = await dispatchPendingWebhooks(
        pool,
        config,
        fetchImpl as unknown as typeof fetch,
      );

      expect(result).toEqual({ dispatched: 1, succeeded: 0, failed: 1 });

      const retryQuery = queries.find((q) =>
        q.text.includes("SET status = 'pending'"),
      );
      expect(retryQuery).toBeDefined();
      expect(retryQuery?.values).toEqual(["evt-2", 2, "Connection refused"]);
    });

    it("marks status = 'failed' when attempts >= 5", async () => {
      const mockRows = [
        {
          id: "evt-3",
          event_type: "task.failed",
          entity_id: "tsk-3",
          payload: { taskId: "tsk-3" },
          attempts: 5,
          created_at: new Date("2026-12-10T00:00:00Z"),
        },
      ];

      const queries: { text: string; values?: unknown[] | undefined }[] = [];
      const pool: QueryablePool = {
        query: vi
          .fn()
          .mockImplementation(async (text: string, values?: unknown[]) => {
            queries.push({ text, values });
            if (text.includes("WITH claimed AS")) {
              return { rows: mockRows, rowCount: 1 };
            }
            return { rows: [], rowCount: 1 };
          }),
      };

      const config = loadConfig({
        NODE_ENV: "test",
        WEBHOOK_TARGET_URL: "https://events.example.com/webhook",
      });

      const fetchImpl = vi
        .fn()
        .mockResolvedValue(
          new Response("Service Unavailable", { status: 503 }),
        );

      const result = await dispatchPendingWebhooks(
        pool,
        config,
        fetchImpl as unknown as typeof fetch,
      );

      expect(result).toEqual({ dispatched: 1, succeeded: 0, failed: 1 });

      const failedQuery = queries.find((q) =>
        q.text.includes("status = 'failed'"),
      );
      expect(failedQuery).toBeDefined();
      expect(failedQuery?.values).toEqual(["evt-3", "HTTP 503: "]);
    });
  });

  describe("HTTP endpoints /ext/webhooks/*", () => {
    it("GET /ext/webhooks/status requires admin/director and returns counts", async () => {
      const pool: QueryablePool = {
        query: vi.fn().mockImplementation(async (text: string) => {
          if (text.includes("FILTER")) {
            return {
              rows: [
                {
                  pending_count: 3,
                  processing_count: 1,
                  failed_count: 0,
                  delivered_count: 12,
                },
              ],
            };
          }
          return { rows: [] };
        }),
      };

      const config = loadConfig({
        NODE_ENV: "test",
        OIDC_ISSUER: issuer,
        OIDC_AUDIENCE: audience,
        WEBHOOK_TARGET_URL: "https://events.example.com/webhook",
      });

      const app = await createApp({
        config,
        pool,
        jwks,
        schema: createOfflineSchema(),
      });
      appsToRelease.push(app);

      // 1. Unauthenticated -> 401
      const unauthRes = await app.app.request("/ext/webhooks/status");
      expect(unauthRes.status).toBe(401);

      // 2. studio_artist -> 403
      const artistToken = await issueToken({ groups: ["studio_artist"] });
      const artistRes = await app.app.request("/ext/webhooks/status", {
        headers: { Authorization: `Bearer ${artistToken}` },
      });
      expect(artistRes.status).toBe(403);

      // 3. studio_admin -> 200
      const adminToken = await issueToken({ groups: ["studio_admin"] });
      const adminRes = await app.app.request("/ext/webhooks/status", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(adminRes.status).toBe(200);
      const json = await adminRes.json();
      expect(json).toEqual({
        pendingCount: 3,
        processingCount: 1,
        failedCount: 0,
        deliveredCount: 12,
        targetUrlConfigured: true,
      });
    });

    it("POST /ext/webhooks/flush requires admin/director and executes dispatch", async () => {
      const pool: QueryablePool = {
        query: vi.fn().mockImplementation(async (text: string) => {
          if (text.includes("WITH claimed AS")) {
            return { rows: [], rowCount: 0 };
          }
          return { rows: [] };
        }),
      };

      const config = loadConfig({
        NODE_ENV: "test",
        OIDC_ISSUER: issuer,
        OIDC_AUDIENCE: audience,
        WEBHOOK_TARGET_URL: "https://events.example.com/webhook",
      });

      const app = await createApp({
        config,
        pool,
        jwks,
        schema: createOfflineSchema(),
      });
      appsToRelease.push(app);

      // Director token
      const dirToken = await issueToken({ groups: ["studio_director"] });
      const flushRes = await app.app.request("/ext/webhooks/flush", {
        method: "POST",
        headers: { Authorization: `Bearer ${dirToken}` },
      });

      expect(flushRes.status).toBe(200);
      const json = await flushRes.json();
      expect(json).toEqual({ dispatched: 0, succeeded: 0, failed: 0 });
    });
  });
});
