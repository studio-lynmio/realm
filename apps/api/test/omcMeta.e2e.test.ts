import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type CreatedApp, createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

interface GraphQLResponse<T = Record<string, unknown>> {
  data?: T;
  errors?: Array<{
    message: string;
    extensions?: { code?: string };
  }>;
}

describe.runIf(Boolean(testDatabaseUrl))(
  "omc_meta Readonly Views & PostGraphile v5 /graphql E2E",
  () => {
    const issuer = "https://auth.studio.lynmio.local/application/o/realm/";
    const audience = "realm";

    let pool: Pool;
    let createdApp: CreatedApp;
    let anonToken: string;

    async function graphqlRequest<T = Record<string, unknown>>(
      query: string,
      variables?: Record<string, unknown>,
    ): Promise<GraphQLResponse<T>> {
      const res = await createdApp.app.request("/graphql", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          ...(anonToken ? { authorization: `Bearer ${anonToken}` } : {}),
        },
        body: JSON.stringify({ query, variables }),
      });
      expect(res.status).toBe(200);
      return (await res.json()) as GraphQLResponse<T>;
    }

    beforeAll(async () => {
      const pair = await generateKeyPair("RS256");
      const publicJwk = await exportJWK(pair.publicKey);
      publicJwk.kid = "omc-meta-e2e-key";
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
      const jwks = createLocalJWKSet({ keys: [publicJwk] });
      createdApp = await createApp({ config, pool, jwks });

      anonToken = await new SignJWT({
        sub: "omc-meta-e2e-artist",
        groups: ["studio_artist"],
      })
        .setProtectedHeader({ alg: "RS256", kid: "omc-meta-e2e-key" })
        .setIssuer(issuer)
        .setAudience(audience)
        .setExpirationTime("1h")
        .sign(pair.privateKey);
    });

    afterAll(async () => {
      await pool?.end();
    });

    it("v1SkosConceptsList returns all 94 canonical Full-IRI SKOS concepts", async () => {
      const res = await graphqlRequest<{
        v1SkosConceptsList: Array<{
          conceptIri: string;
          schemeIri: string;
          exactMatchIri: string | null;
          notation: string;
          curie: string | null;
          prefLabel: string;
        }>;
      }>(`
        query ListSkosConcepts {
          v1SkosConceptsList {
            conceptIri
            schemeIri
            exactMatchIri
            notation
            curie
            prefLabel
          }
        }
      `);

      expect(res.errors).toBeUndefined();
      const concepts = res.data?.v1SkosConceptsList ?? [];
      expect(concepts.length).toBe(94);
      for (const c of concepts) {
        expect(c.conceptIri).toMatch(/^https:\/\/lynmio\.com\/ontology\//);
        expect(c.schemeIri).toMatch(/^https:\/\/lynmio\.com\/ontology\//);
        expect(c.notation.length).toBeGreaterThan(0);
        expect(c.prefLabel.length).toBeGreaterThan(0);
      }
    });

    it("v1ValidationSchemataList returns the 7 active Draft 2020-12 JSON schemas", async () => {
      const res = await graphqlRequest<{
        v1ValidationSchemataList: Array<{
          entityType: string;
          jsonldContextIri: string;
          schemaJson: Record<string, unknown>;
          isActive: boolean;
          createdAt: string;
        }>;
      }>(`
        query ListValidationSchemas {
          v1ValidationSchemataList {
            entityType
            jsonldContextIri
            schemaJson
            isActive
            createdAt
          }
        }
      `);

      expect(res.errors).toBeUndefined();
      const schemas = res.data?.v1ValidationSchemataList ?? [];
      expect(schemas.length).toBe(7);

      const entityTypes = schemas.map((s) => s.entityType).sort();
      expect(entityTypes).toEqual([
        "omc:Asset",
        "omc:DigitalDocument",
        "omc:MediaCreationContext",
        "omc:Participant",
        "omc:Task",
        "omd:DistributionChannel",
        "prov:Activity",
      ]);

      for (const s of schemas) {
        expect(s.isActive).toBe(true);
        expect(s.schemaJson).toBeTypeOf("object");
        expect(s.schemaJson.$schema).toBe(
          "https://json-schema.org/draft/2020-12/schema",
        );
      }
    });
  },
);
