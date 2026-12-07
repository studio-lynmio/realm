import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type CreatedApp, createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.runIf(Boolean(testDatabaseUrl))(
  "PostGraphile + PostgreSQL integration",
  () => {
    const issuer = "https://auth.studio.lynmio.local/application/o/realm/";
    const audience = "realm";

    let pool: Pool;
    let createdApp: CreatedApp;
    let privateKey: CryptoKey;

    beforeAll(async () => {
      const pair = await generateKeyPair("RS256");
      privateKey = pair.privateKey;
      const publicJwk = await exportJWK(pair.publicKey);
      publicJwk.kid = "pg-int-key";
      publicJwk.use = "sig";
      publicJwk.alg = "RS256";

      const config = loadConfig({
        NODE_ENV: "test",
        AUTH_MODE: "oidc",
        DATABASE_URL: testDatabaseUrl,
        OIDC_ISSUER: issuer,
        OIDC_AUDIENCE: audience,
      });

      pool = new Pool({ connectionString: testDatabaseUrl });
      createdApp = await createApp({
        config,
        pool,
        jwks: createLocalJWKSet({ keys: [publicJwk] }),
      });
    });

    afterAll(async () => {
      await createdApp?.release();
      await pool?.end();
    });

    it("serves /readyz and introspects api schema over /graphql", async () => {
      const readyRes = await createdApp.app.request("/readyz");
      expect(readyRes.status).toBe(200);

      const token = await new SignJWT({ groups: ["studio_admin"] })
        .setProtectedHeader({ alg: "RS256", kid: "pg-int-key" })
        .setSubject("integration-admin")
        .setIssuer(issuer)
        .setAudience(audience)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);

      const res = await createdApp.app.request("/graphql", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          query: "{ __schema { queryType { fields { name } } } }",
        }),
      });

      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        data?: {
          __schema?: { queryType?: { fields?: Array<{ name: string }> } };
        };
      };
      const fieldNames =
        json.data?.__schema?.queryType?.fields?.map((f) => f.name) ?? [];
      expect(fieldNames).toContain("v1Assets");
      expect(fieldNames).toContain("v1Tasks");
      expect(fieldNames).toContain("getEntityNeighborhood");
    });
  },
);
