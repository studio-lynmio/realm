import { lambda, makeGrafastSchema } from "grafast";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { type CreatedApp, createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { QueryablePool } from "../src/routes/ext.js";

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

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222";
const VALID_UUID_3 = "33333333-3333-4333-8333-333333333333";

describe("Workflow Proxy Routes (/ext/workflows/*)", () => {
  const issuer = "https://auth.studio.lynmio.local/application/o/realm/";
  const audience = "realm";

  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  const appsToRelease: CreatedApp[] = [];

  beforeAll(async () => {
    const pair = await generateKeyPair("RS256");
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    publicJwk.kid = "workflow-test-key";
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
      .setProtectedHeader({ alg: "RS256", kid: "workflow-test-key" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(claims.sub ?? "admin-user")
      .setIssuedAt()
      .setExpirationTime("2h");
    return token.sign(privateKey);
  }

  async function setupApp(
    mockFetch: typeof fetch,
    extraEnv: Record<string, string> = {},
  ) {
    const pool: QueryablePool = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
    };

    const config = loadConfig({
      NODE_ENV: "test",
      OIDC_ISSUER: issuer,
      OIDC_AUDIENCE: audience,
      WORKFLOW_ENGINE_URL: "http://127.0.0.1:8001/",
      ...extraEnv,
    });

    const app = await createApp({
      config,
      pool,
      jwks,
      schema: createOfflineSchema(),
      workflowFetchImpl: mockFetch,
    });
    appsToRelease.push(app);
    return app;
  }

  describe("Authentication and RBAC", () => {
    it("returns 401 when unauthenticated on all 5 routes", async () => {
      const mockFetch = vi.fn();
      const { app } = await setupApp(mockFetch as unknown as typeof fetch);

      const endpoints = [
        { method: "GET", path: "/ext/workflows/health" },
        {
          method: "POST",
          path: `/ext/workflows/definitions/${VALID_UUID_1}/validate`,
        },
        { method: "POST", path: "/ext/workflows/instances" },
        {
          method: "POST",
          path: `/ext/workflows/instances/${VALID_UUID_1}/cancel`,
        },
        {
          method: "POST",
          path: `/ext/workflows/instances/${VALID_UUID_1}/signal`,
        },
      ];

      for (const ep of endpoints) {
        const res = await app.request(ep.path, {
          method: ep.method,
          headers: { "Content-Type": "application/json" },
        });
        expect(res.status).toBe(401);
      }
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("returns 403 for studio_artist on mutate routes, but allows GET /ext/workflows/health with 200", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status: "healthy" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
      const { app } = await setupApp(mockFetch as unknown as typeof fetch);
      const artistToken = await issueToken({
        groups: ["studio_artist"],
        sub: "artist-1",
      });

      // GET /ext/workflows/health should succeed (200)
      const healthRes = await app.request("/ext/workflows/health", {
        headers: { Authorization: `Bearer ${artistToken}` },
      });
      expect(healthRes.status).toBe(200);
      expect(await healthRes.json()).toEqual({ status: "healthy" });

      // Mutate routes should return 403
      const mutateEndpoints = [
        {
          method: "POST",
          path: `/ext/workflows/definitions/${VALID_UUID_1}/validate`,
        },
        {
          method: "POST",
          path: "/ext/workflows/instances",
          body: JSON.stringify({ definitionId: VALID_UUID_1 }),
        },
        {
          method: "POST",
          path: `/ext/workflows/instances/${VALID_UUID_1}/cancel`,
        },
        {
          method: "POST",
          path: `/ext/workflows/instances/${VALID_UUID_1}/signal`,
          body: JSON.stringify({ signalName: "approve" }),
        },
      ];

      for (const ep of mutateEndpoints) {
        const res = await app.request(ep.path, {
          method: ep.method,
          headers: {
            Authorization: `Bearer ${artistToken}`,
            "Content-Type": "application/json",
          },
          ...(ep.body !== undefined ? { body: ep.body } : {}),
        });
        expect(res.status).toBe(403);
      }
    });
  });

  describe("Validation errors (400)", () => {
    it("returns 400 on invalid UUID path params or missing required fields", async () => {
      const mockFetch = vi.fn();
      const { app } = await setupApp(mockFetch as unknown as typeof fetch);
      const adminToken = await issueToken({
        groups: ["studio_admin"],
        sub: "admin-1",
      });
      const headers = {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      };

      // Invalid definition_id in validate path
      const resVal = await app.request(
        "/ext/workflows/definitions/not-a-uuid/validate",
        {
          method: "POST",
          headers,
        },
      );
      expect(resVal.status).toBe(400);
      expect(await resVal.json()).toEqual({ error: "invalid_definition_id" });

      // Missing definition_id in instances body
      const resInstMissing = await app.request("/ext/workflows/instances", {
        method: "POST",
        headers,
        body: JSON.stringify({}),
      });
      expect(resInstMissing.status).toBe(400);
      expect(await resInstMissing.json()).toEqual({
        error: "invalid_definition_id",
      });

      // Invalid definition_id in instances body
      const resInstInvalid = await app.request("/ext/workflows/instances", {
        method: "POST",
        headers,
        body: JSON.stringify({ definitionId: "bad-uuid" }),
      });
      expect(resInstInvalid.status).toBe(400);

      // Invalid context_id
      const resInstContext = await app.request("/ext/workflows/instances", {
        method: "POST",
        headers,
        body: JSON.stringify({
          definitionId: VALID_UUID_1,
          contextId: "bad-context",
        }),
      });
      expect(resInstContext.status).toBe(400);
      expect(await resInstContext.json()).toEqual({
        error: "invalid_context_id",
      });

      // Invalid cancel path id
      const resCancel = await app.request(
        "/ext/workflows/instances/invalid-id/cancel",
        {
          method: "POST",
          headers,
        },
      );
      expect(resCancel.status).toBe(400);
      expect(await resCancel.json()).toEqual({ error: "invalid_instance_id" });

      // Invalid signal path id
      const resSignalId = await app.request(
        "/ext/workflows/instances/invalid-id/signal",
        {
          method: "POST",
          headers,
          body: JSON.stringify({ signalName: "proceed" }),
        },
      );
      expect(resSignalId.status).toBe(400);
      expect(await resSignalId.json()).toEqual({
        error: "invalid_instance_id",
      });

      // Missing signalName
      const resSignalName = await app.request(
        `/ext/workflows/instances/${VALID_UUID_1}/signal`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({}),
        },
      );
      expect(resSignalName.status).toBe(400);
      expect(await resSignalName.json()).toEqual({
        error: "invalid_signal_name",
      });

      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe("POST /ext/workflows/instances normalization and security invariant", () => {
    it("normalizes camelCase to snake_case and overwrites client-supplied started_by", async () => {
      let capturedUrl = "";
      let capturedOptions: RequestInit | undefined;

      const mockFetch = vi.fn().mockImplementation((url, opts) => {
        capturedUrl = String(url);
        capturedOptions = opts;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              instance_id: VALID_UUID_2,
              status: "running",
            }),
            {
              status: 201,
              headers: { "Content-Type": "application/json" },
            },
          ),
        );
      });

      const { app } = await setupApp(mockFetch as unknown as typeof fetch);
      const directorToken = await issueToken({
        groups: ["studio_director"],
        sub: "director-sub-123",
      });

      const res = await app.request("/ext/workflows/instances", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${directorToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          definitionId: VALID_UUID_1,
          contextId: VALID_UUID_2,
          subjectEntityId: VALID_UUID_3,
          initialData: { quality: "high", count: 42 },
          started_by: "spoofed-fake-admin",
          startedBy: "another-spoof",
        }),
      });

      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json).toEqual({
        instance_id: VALID_UUID_2,
        status: "running",
      });

      expect(capturedUrl).toBe("http://127.0.0.1:8001/internal/instances");
      expect(capturedOptions?.method).toBe("POST");

      const sentBody = JSON.parse(String(capturedOptions?.body));
      expect(sentBody).toEqual({
        definition_id: VALID_UUID_1,
        context_id: VALID_UUID_2,
        subject_entity_id: VALID_UUID_3,
        initial_data: { quality: "high", count: 42 },
        // SECURITY INVARIANT: Overwritten with auth.sub!
        started_by: "director-sub-123",
      });
      expect(sentBody.started_by).not.toBe("spoofed-fake-admin");
    });
  });

  describe("Happy paths (200) for validate, cancel, signal", () => {
    it("proxies validate definition with bpmn_xml forwarded", async () => {
      let capturedBody: Record<string, unknown> | undefined;
      const mockFetch = vi.fn().mockImplementation((_url, opts) => {
        capturedBody = JSON.parse(opts.body);
        return Promise.resolve(
          new Response(
            JSON.stringify({ valid: true, tasks: ["user_task_1"] }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            },
          ),
        );
      });

      const { app } = await setupApp(mockFetch as unknown as typeof fetch);
      const adminToken = await issueToken({ groups: ["studio_admin"] });

      const res = await app.request(
        `/ext/workflows/definitions/${VALID_UUID_1}/validate`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${adminToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ bpmnXml: "<definitions ... />" }),
        },
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        valid: true,
        tasks: ["user_task_1"],
      });
      expect(capturedBody).toEqual({ bpmn_xml: "<definitions ... />" });
    });

    it("proxies cancel instance", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            instance_id: VALID_UUID_1,
            status: "cancelled",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );

      const { app } = await setupApp(mockFetch as unknown as typeof fetch);
      const adminToken = await issueToken({ groups: ["studio_admin"] });

      const res = await app.request(
        `/ext/workflows/instances/${VALID_UUID_1}/cancel`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${adminToken}`,
          },
        },
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        instance_id: VALID_UUID_1,
        status: "cancelled",
      });
    });

    it("proxies signal instance", async () => {
      let capturedBody: Record<string, unknown> | undefined;
      const mockFetch = vi.fn().mockImplementation((_url, opts) => {
        capturedBody = JSON.parse(opts.body);
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "signaled",
              instance_id: VALID_UUID_1,
            }),
            {
              status: 200,
              headers: { "Content-Type": "application/json" },
            },
          ),
        );
      });

      const { app } = await setupApp(mockFetch as unknown as typeof fetch);
      const adminToken = await issueToken({ groups: ["studio_admin"] });

      const res = await app.request(
        `/ext/workflows/instances/${VALID_UUID_1}/signal`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${adminToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            signal_name: "review_approved",
            payload: { notes: "looks great" },
          }),
        },
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        status: "signaled",
        instance_id: VALID_UUID_1,
      });
      expect(capturedBody).toEqual({
        signal_name: "review_approved",
        payload: { notes: "looks great" },
      });
    });
  });

  describe("Error passthrough (422) and upstream failure (502)", () => {
    it("passes through 422 from FastAPI on invalid BPMN / RestrictedPython AST", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            detail: "Forbidden AST node: Import",
          }),
          {
            status: 422,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );

      const { app } = await setupApp(mockFetch as unknown as typeof fetch);
      const adminToken = await issueToken({ groups: ["studio_admin"] });

      const res = await app.request(
        `/ext/workflows/definitions/${VALID_UUID_1}/validate`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${adminToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ bpmn_xml: "<evil-script />" }),
        },
      );

      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({
        detail: "Forbidden AST node: Import",
      });
    });

    it("returns 502 with workflow_engine_unavailable when upstream throws network error", async () => {
      const mockFetch = vi
        .fn()
        .mockRejectedValue(new Error("Connection refused (ECONNREFUSED)"));

      const { app } = await setupApp(mockFetch as unknown as typeof fetch);
      const adminToken = await issueToken({ groups: ["studio_admin"] });

      const res = await app.request("/ext/workflows/health", {
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });

      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({
        error: "workflow_engine_unavailable",
      });
    });

    it("proxies GET /ext/workflows/connectors for authenticated users and forwards ?refresh=1", async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            provider: "windmill",
            degraded: false,
            connectors: [{ actionKey: "dcc.inspect_avatar_mesh" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

      const { app } = await setupApp(mockFetch as unknown as typeof fetch);

      // Unauthenticated -> 401
      const unauthRes = await app.request("/ext/workflows/connectors");
      expect(unauthRes.status).toBe(401);

      // Authenticated artist -> 200 and ?refresh=1 forwarded
      const artistToken = await issueToken({ groups: ["studio_artist"] });
      const res = await app.request("/ext/workflows/connectors?refresh=1", {
        headers: { Authorization: `Bearer ${artistToken}` },
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        provider: "windmill",
        degraded: false,
        connectors: [{ actionKey: "dcc.inspect_avatar_mesh" }],
      });
      expect(mockFetch).toHaveBeenCalledWith(
        "http://127.0.0.1:8001/internal/connectors?refresh=1",
        expect.objectContaining({ method: "GET" }),
      );
    });

    it("allows WORKFLOW_SERVICE_TOKEN on instances & signal, forces started_by=service:windmill, and rejects wrong token", async () => {
      const mockFetch = vi.fn().mockImplementation(
        async () =>
          new Response(JSON.stringify({ id: VALID_UUID_2, status: "running" }), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          }),
      );

      const { app } = await setupApp(mockFetch as unknown as typeof fetch, {
        WORKFLOW_SERVICE_TOKEN: "wm-secret-token-123",
      });

      // Wrong token -> 401
      const badRes = await app.request("/ext/workflows/instances", {
        method: "POST",
        headers: {
          Authorization: "Bearer wrong-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ definition_id: VALID_UUID_1 }),
      });
      expect(badRes.status).toBe(401);

      // Valid service token -> 201 and started_by forced to service:windmill
      const okRes = await app.request("/ext/workflows/instances", {
        method: "POST",
        headers: {
          Authorization: "Bearer wm-secret-token-123",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          definition_id: VALID_UUID_1,
          started_by: "spoofed-attacker",
        }),
      });
      expect(okRes.status).toBe(201);
      const forwardedInit = mockFetch.mock.calls[0]?.[1] as RequestInit;
      expect(JSON.parse(String(forwardedInit.body))).toEqual({
        definition_id: VALID_UUID_1,
        started_by: "service:windmill",
      });

      // Valid service token on signal -> 201/200 forwarded
      const sigRes = await app.request(
        `/ext/workflows/instances/${VALID_UUID_2}/signal`,
        {
          method: "POST",
          headers: {
            Authorization: "Bearer wm-secret-token-123",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ signal_name: "p4_submitted" }),
        },
      );
      expect(sigRes.status).toBe(201);
    });
  });
});
