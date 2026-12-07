import { context, lambda, makeGrafastSchema } from "grafast";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { type CreatedApp, createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

function createOfflineSchema() {
  return makeGrafastSchema({
    typeDefs: /* GraphQL */ `
      type Query {
        ping: String!
        currentPgSettings: String!
      }
    `,
    objects: {
      Query: {
        plans: {
          ping() {
            return lambda(null, () => "pong");
          },
          currentPgSettings() {
            return lambda(context(), (ctx) => {
              const pgCtx = ctx as { pgSettings?: Record<string, string> };
              return JSON.stringify(pgCtx.pgSettings ?? null);
            });
          },
        },
      },
    },
  });
}

describe("HTTP app, middleware ordering, GraphQL & R2 presign sidecar", () => {
  const issuer = "https://auth.studio.lynmio.local/application/o/realm/";
  const audience = "realm";
  const validAssetId = "550e8400-e29b-41d4-a716-446655440000";

  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  const appsToRelease: CreatedApp[] = [];

  beforeAll(async () => {
    const pair = await generateKeyPair("RS256");
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    publicJwk.kid = "app-test-key";
    publicJwk.use = "sig";
    publicJwk.alg = "RS256";
    jwks = createLocalJWKSet({ keys: [publicJwk] });
  });

  afterEach(async () => {
    while (appsToRelease.length > 0) {
      const created = appsToRelease.pop();
      if (created) {
        await created.release();
      }
    }
  });

  async function signJwt(
    sub: string,
    groups: string[],
    exp: string | number = "10m",
  ): Promise<string> {
    return new SignJWT({ groups })
      .setProtectedHeader({ alg: "RS256", kid: "app-test-key" })
      .setSubject(sub)
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(privateKey);
  }

  async function buildTestApp(overrides?: {
    nodeEnv?: "development" | "test" | "production";
    authMode?: "dev" | "oidc";
    poolQuery?: (sql: string) => Promise<unknown>;
  }): Promise<CreatedApp> {
    const config = loadConfig({
      NODE_ENV: overrides?.nodeEnv ?? "test",
      AUTH_MODE: overrides?.authMode ?? "oidc",
      OIDC_ISSUER: issuer,
      OIDC_AUDIENCE: audience,
      R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com",
      R2_BUCKET: "realm-assets-test",
      R2_ACCESS_KEY_ID: "AKIAIOSFODNN7EXAMPLE",
      R2_SECRET_ACCESS_KEY: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      R2_REGION: "auto",
    });

    const created = await createApp({
      config,
      jwks,
      pool: {
        query:
          overrides?.poolQuery ?? (async () => ({ rows: [{ "?column?": 1 }] })),
      },
      schema: createOfflineSchema(),
      now: () => 1_700_000_000_000,
    });
    appsToRelease.push(created);
    return created;
  }

  it("serves /healthz and /readyz based on DB pool health", async () => {
    const healthy = await buildTestApp();
    const healthRes = await healthy.app.request("/healthz");
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ status: "ok" });

    const readyRes = await healthy.app.request("/readyz");
    expect(readyRes.status).toBe(200);
    expect(await readyRes.json()).toEqual({ status: "ready" });

    const unhealthy = await buildTestApp({
      poolQuery: async () => {
        throw new Error("connection refused");
      },
    });
    const notReadyRes = await unhealthy.app.request("/readyz");
    expect(notReadyRes.status).toBe(503);
    expect(await notReadyRes.json()).toEqual({ status: "not_ready" });
  });

  it("returns HTTP 401 { error: 'invalid_token' } before Grafserv on bad Bearer token", async () => {
    const { app } = await buildTestApp();
    const expired = await signJwt(
      "artist-1",
      ["studio_artist"],
      Math.floor(Date.now() / 1000) - 30,
    );

    for (const badToken of ["malformed-token", expired]) {
      const res = await app.request("/graphql", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          authorization: `Bearer ${badToken}`,
        },
        body: JSON.stringify({ query: "{ ping }" }),
      });

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "invalid_token" });
    }
  });

  it("propagates studio_anon when Authorization is missing and JWT claims when valid", async () => {
    const { app } = await buildTestApp();

    const anonRes = await app.request("/graphql", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ query: "{ ping currentPgSettings }" }),
    });
    expect(anonRes.status).toBe(200);
    const anonPayload = (await anonRes.json()) as {
      data: { ping: string; currentPgSettings: string };
    };
    expect(anonPayload.data.ping).toBe("pong");
    expect(JSON.parse(anonPayload.data.currentPgSettings)).toEqual({
      role: "studio_anon",
      "jwt.claims.sub": "",
      "jwt.claims.groups": "[]",
    });

    const token = await signJwt("artist-42", ["studio_artist"]);
    const authRes = await app.request("/graphql", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ query: "{ currentPgSettings }" }),
    });
    expect(authRes.status).toBe(200);
    const authPayload = (await authRes.json()) as {
      data: { currentPgSettings: string };
    };
    expect(JSON.parse(authPayload.data.currentPgSettings)).toEqual({
      role: "studio_artist",
      "jwt.claims.sub": "artist-42",
      "jwt.claims.groups": JSON.stringify(["studio_artist"]),
    });
  });

  it("disables GraphiQL and schema introspection in production mode", async () => {
    const devApp = await buildTestApp({
      nodeEnv: "development",
      authMode: "dev",
    });
    const devIntrospection = await devApp.app.request("/graphql", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ query: "{ __schema { queryType { name } } }" }),
    });
    expect(devIntrospection.status).toBe(200);
    const devBody = (await devIntrospection.json()) as {
      data?: { __schema?: { queryType?: { name?: string } } };
      errors?: unknown[];
    };
    expect(devBody.data?.__schema?.queryType?.name).toBe("Query");

    const prodApp = await buildTestApp({
      nodeEnv: "production",
      authMode: "oidc",
    });
    const prodGraphiql = await prodApp.app.request("/");
    expect(prodGraphiql.status).toBe(404);

    const prodIntrospection = await prodApp.app.request("/graphql", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/graphql-response+json",
      },
      body: JSON.stringify({ query: "{ __schema { queryType { name } } }" }),
    });
    expect(prodIntrospection.status).toBe(400);
    const prodBody = (await prodIntrospection.json()) as {
      errors?: Array<{ message: string }>;
    };
    expect(prodBody.errors?.[0]?.message).toMatch(
      /GraphQL introspection has been disabled/i,
    );
  });

  it("enforces auth, role, validation, and offline SigV4 presigning on POST /ext/presign-upload", async () => {
    const { app } = await buildTestApp();

    const unauthRes = await app.request("/ext/presign-upload", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        assetId: validAssetId,
        filename: "hero_rig.usd",
        contentType: "application/octet-stream",
        byteSize: 1024,
      }),
    });
    expect(unauthRes.status).toBe(401);

    const badTokenRes = await app.request("/ext/presign-upload", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer bad.token.here",
      },
      body: JSON.stringify({}),
    });
    expect(badTokenRes.status).toBe(401);
    expect(await badTokenRes.json()).toEqual({ error: "invalid_token" });

    const anonToken = await signJwt("guest-1", ["studio_anon"]);
    const forbiddenRes = await app.request("/ext/presign-upload", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${anonToken}`,
      },
      body: JSON.stringify({
        assetId: validAssetId,
        filename: "hero_rig.usd",
        contentType: "application/octet-stream",
        byteSize: 1024,
      }),
    });
    expect(forbiddenRes.status).toBe(403);

    const artistToken = await signJwt("artist-7", ["studio_artist"]);
    const badInputRes = await app.request("/ext/presign-upload", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${artistToken}`,
      },
      body: JSON.stringify({
        assetId: "not-a-uuid",
        filename: "",
        contentType: "invalid",
        byteSize: 999_999_999,
      }),
    });
    expect(badInputRes.status).toBe(400);

    const validRes = await app.request("/ext/presign-upload", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${artistToken}`,
      },
      body: JSON.stringify({
        assetId: validAssetId,
        filename: "../../weird path/Hero Rig v01.usd",
        contentType: "model/vnd.usd",
        byteSize: 4096,
      }),
    });
    expect(validRes.status).toBe(200);
    const body = (await validRes.json()) as {
      uploadUrl: string;
      objectKey: string;
      expiresInSeconds: number;
      requiredHeaders: Record<string, string>;
    };

    expect(body.expiresInSeconds).toBe(300);
    expect(body.requiredHeaders).toEqual({ "Content-Type": "model/vnd.usd" });
    expect(body.objectKey).toBe(
      `assets/${validAssetId}/1700000000000-Hero_Rig_v01.usd`,
    );

    const signedUrl = new URL(body.uploadUrl);
    expect(signedUrl.origin).toBe("https://acct.r2.cloudflarestorage.com");
    expect(signedUrl.pathname).toBe(`/realm-assets-test/${body.objectKey}`);
    expect(signedUrl.searchParams.get("X-Amz-Algorithm")).toBe(
      "AWS4-HMAC-SHA256",
    );
    expect(signedUrl.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(signedUrl.searchParams.get("X-Amz-Signature")).toMatch(
      /^[0-9a-f]{64}$/,
    );
  });
});
