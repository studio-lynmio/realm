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

  it("enforces auth, role, validation, and offline SigV4 presigning on POST /ext/presign-upload and GET /ext/media", async () => {
    const { app } = await buildTestApp();

    const unauthRes = await app.request("/ext/presign-upload", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ownerId: validAssetId,
        scope: "page",
        filename: "hero_rig.png",
        contentType: "image/png",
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
        ownerId: validAssetId,
        scope: "page",
        filename: "hero_rig.png",
        contentType: "image/png",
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
        ownerId: "not-a-uuid",
        scope: "invalid_scope",
        filename: "",
        contentType: "invalid",
        byteSize: 999_999_999,
      }),
    });
    expect(badInputRes.status).toBe(400);

    // Reject text/html and application/xhtml+xml
    const htmlRes = await app.request("/ext/presign-upload", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${artistToken}`,
      },
      body: JSON.stringify({
        ownerId: validAssetId,
        scope: "attachment",
        filename: "malicious.html",
        contentType: "text/html",
        byteSize: 1024,
      }),
    });
    expect(htmlRes.status).toBe(400);

    // Reject non-raster images for avatar scope
    const avatarPdfRes = await app.request("/ext/presign-upload", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${artistToken}`,
      },
      body: JSON.stringify({
        ownerId: validAssetId,
        scope: "avatar",
        filename: "avatar.pdf",
        contentType: "application/pdf",
        byteSize: 1024,
      }),
    });
    expect(avatarPdfRes.status).toBe(400);

    // Reject byteSize exceeding scope limits (page max 25 MiB)
    const oversizeRes = await app.request("/ext/presign-upload", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${artistToken}`,
      },
      body: JSON.stringify({
        ownerId: validAssetId,
        scope: "page",
        filename: "huge.png",
        contentType: "image/png",
        byteSize: 30_000_000,
      }),
    });
    expect(oversizeRes.status).toBe(400);

    // Valid presign upload for page scope
    const validRes = await app.request("/ext/presign-upload", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${artistToken}`,
      },
      body: JSON.stringify({
        ownerId: validAssetId,
        scope: "page",
        filename: "../../weird path/Hero Rig v01.png",
        contentType: "image/png",
        byteSize: 4096,
      }),
    });
    expect(validRes.status).toBe(200);
    const body = (await validRes.json()) as {
      uploadUrl: string;
      objectKey: string;
      readUrl: string;
      expiresInSeconds: number;
      requiredHeaders: Record<string, string>;
    };

    expect(body.expiresInSeconds).toBe(300);
    expect(body.requiredHeaders).toEqual({ "Content-Type": "image/png" });
    expect(body.objectKey).toMatch(
      new RegExp(
        `^realm/media/pages/${validAssetId}/1700000000000-[0-9a-f]{8}-Hero_Rig_v01\\.png$`,
      ),
    );
    expect(body.readUrl).toBe(
      `/ext/media?key=${encodeURIComponent(body.objectKey)}`,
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

    // Test GET /ext/media
    const unauthMediaRes = await app.request(body.readUrl);
    expect(unauthMediaRes.status).toBe(401);

    const badKeyRes = await app.request("/ext/media?key=docs/secret.md", {
      headers: { authorization: `Bearer ${artistToken}` },
    });
    expect(badKeyRes.status).toBe(400);

    const traversalKeyRes = await app.request(
      `/ext/media?key=realm/media/pages/${validAssetId}/../../secret.md`,
      {
        headers: { authorization: `Bearer ${artistToken}` },
      },
    );
    expect(traversalKeyRes.status).toBe(400);

    // Valid GET /ext/media redirect
    const mediaRes = await app.request(body.readUrl, {
      headers: { authorization: `Bearer ${artistToken}` },
    });
    expect(mediaRes.status).toBe(302);
    expect(mediaRes.headers.get("cache-control")).toBe("private, max-age=240");
    const location = mediaRes.headers.get("location");
    expect(location).toBeTruthy();
    const redirectUrl = new URL(location ?? "");
    expect(redirectUrl.origin).toBe("https://acct.r2.cloudflarestorage.com");
    expect(redirectUrl.pathname).toBe(`/realm-assets-test/${body.objectKey}`);
    expect(redirectUrl.searchParams.get("response-content-disposition")).toBe(
      "inline",
    );

    // GET /ext/media with ?redirect=false
    const jsonMediaRes = await app.request(`${body.readUrl}&redirect=false`, {
      headers: { authorization: `Bearer ${artistToken}` },
    });
    expect(jsonMediaRes.status).toBe(200);
    const jsonBody = (await jsonMediaRes.json()) as { readUrl: string };
    expect(jsonBody.readUrl).toBe(redirectUrl.toString());

    // Non-safe-inline (e.g. .svg) gets response-content-disposition=attachment
    const svgKey = `realm/media/pages/${validAssetId}/1700000000000-12345678-test.svg`;
    const svgRes = await app.request(
      `/ext/media?key=${encodeURIComponent(svgKey)}`,
      {
        headers: { authorization: `Bearer ${artistToken}` },
      },
    );
    expect(svgRes.status).toBe(302);
    const svgLocation = svgRes.headers.get("location");
    expect(svgLocation).toBeTruthy();
    const svgRedirectUrl = new URL(svgLocation ?? "");
    expect(
      svgRedirectUrl.searchParams.get("response-content-disposition"),
    ).toBe("attachment");
  });
});
