import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type { AuthContext, JwtVerifier } from "../src/auth/jwt.js";
import {
  type CollabPool,
  createCollabServer,
  parseDocEntityId,
} from "../src/collab/hocuspocus.js";

describe("collab/hocuspocus", () => {
  const validDocId = "550e8400-e29b-41d4-a716-446655440000";

  describe("parseDocEntityId", () => {
    it("parses valid UUID with doc: prefix", () => {
      expect(parseDocEntityId(`doc:${validDocId}`)).toBe(validDocId);
    });

    it("parses raw valid UUID without prefix", () => {
      expect(parseDocEntityId(validDocId)).toBe(validDocId);
    });

    it("throws on invalid document ID format", () => {
      expect(() => parseDocEntityId("not-a-uuid")).toThrow(
        /Invalid document ID format/,
      );
      expect(() => parseDocEntityId("doc:invalid")).toThrow(
        /Invalid document ID format/,
      );
    });
  });

  describe("createCollabServer hooks", () => {
    function createMockDeps(overrides?: {
      authContext?: AuthContext;
      queryFn?: (text: string, values?: unknown[]) => Promise<{ rows: any[] }>;
    }) {
      const mockAuth: AuthContext = overrides?.authContext ?? {
        authenticated: true,
        role: "studio_artist",
        sub: "user-123",
        groups: ["studio_artist"],
      };

      const jwtVerifier: JwtVerifier = {
        verifyBearerToken: vi.fn(async (token: string) => {
          if (token === "valid-token") return mockAuth;
          throw new Error("Invalid token");
        }),
        resolveFromHeaders: vi.fn(async () => mockAuth),
      };

      const pool: CollabPool = {
        query: vi.fn(
          overrides?.queryFn ??
            (async () => ({
              rows: [],
            })),
        ),
      };

      return { jwtVerifier, pool, mockAuth };
    }

    it("authenticates via bearer token and grants read-write to studio_artist", async () => {
      const { jwtVerifier, pool } = createMockDeps();
      const server = createCollabServer({ pool, jwtVerifier });

      const connectionConfig = { readOnly: false, isAuthenticated: false };
      const context: any = {};

      const auth = await (server.configuration.onAuthenticate as any)({
        token: "valid-token",
        request: {},
        connectionConfig,
        context,
        documentName: `doc:${validDocId}`,
      });

      expect(auth.role).toBe("studio_artist");
      expect(connectionConfig.readOnly).toBe(false);
      expect(context.auth).toEqual(auth);
    });

    it("sets readOnly = true for studio_anon role", async () => {
      const { jwtVerifier, pool } = createMockDeps({
        authContext: {
          authenticated: false,
          role: "studio_anon",
          sub: null,
          groups: [],
        },
      });
      const server = createCollabServer({ pool, jwtVerifier });

      const connectionConfig = { readOnly: false, isAuthenticated: false };
      const context: any = {};

      const auth = await (server.configuration.onAuthenticate as any)({
        token: "valid-token",
        request: {},
        connectionConfig,
        context,
        documentName: `doc:${validDocId}`,
      });

      expect(auth.role).toBe("studio_anon");
      expect(connectionConfig.readOnly).toBe(true);
    });

    it("falls back to dev mode role in dev environment", async () => {
      const { jwtVerifier, pool } = createMockDeps();
      const server = createCollabServer({
        pool,
        jwtVerifier,
        config: { nodeEnv: "development", authMode: "dev" },
      });

      const connectionConfig = { readOnly: false, isAuthenticated: false };
      const context: any = {};

      const auth = await (server.configuration.onAuthenticate as any)({
        token: "dev-artist",
        request: {},
        connectionConfig,
        context,
        documentName: `doc:${validDocId}`,
      });

      expect(auth.authenticated).toBe(true);
      expect(auth.role).toBe("studio_artist");
      expect(auth.sub).toBe("dev-artist");
    });

    it("loads document and applies yjs_state update", async () => {
      const seedDoc = new Y.Doc();
      const xmlFrag = seedDoc.getXmlFragment("document-store");
      xmlFrag.insert(0, [new Y.XmlElement("paragraph")]);
      const binaryState = Y.encodeStateAsUpdate(seedDoc);

      const queryFn = vi.fn(async (text: string) => {
        if (text.includes("SELECT d.yjs_state")) {
          return {
            rows: [{ yjs_state: Buffer.from(binaryState) }],
          };
        }
        return { rows: [] };
      });

      const { jwtVerifier, pool } = createMockDeps({ queryFn });
      const server = createCollabServer({ pool, jwtVerifier });

      const targetDoc = new Y.Doc();
      await (server.configuration.onLoadDocument as any)({
        documentName: `doc:${validDocId}`,
        document: targetDoc,
        context: {},
      });

      expect(queryFn).toHaveBeenCalledWith(
        expect.stringContaining("SELECT d.yjs_state"),
        [validDocId],
      );
      const loadedFrag = targetDoc.getXmlFragment("document-store");
      expect(loadedFrag.length).toBe(1);
    });

    it("throws if document is not found in database", async () => {
      const queryFn = vi.fn(async () => ({ rows: [] }));
      const { jwtVerifier, pool } = createMockDeps({ queryFn });
      const server = createCollabServer({ pool, jwtVerifier });

      const targetDoc = new Y.Doc();
      await expect(
        (server.configuration.onLoadDocument as any)({
          documentName: `doc:${validDocId}`,
          document: targetDoc,
          context: {},
        }),
      ).rejects.toThrow(`Document not found: ${validDocId}`);
    });

    it("persists document state update and bumps entity updated_at onStoreDocument", async () => {
      const queries: Array<{ text: string; values?: unknown[] | undefined }> =
        [];
      const queryFn = vi.fn(async (text: string, values?: unknown[]) => {
        queries.push({ text, values });
        return { rows: [] };
      });

      const { jwtVerifier, pool } = createMockDeps({ queryFn });
      const server = createCollabServer({ pool, jwtVerifier });

      const docToStore = new Y.Doc();
      const frag = docToStore.getXmlFragment("document-store");
      frag.insert(0, [new Y.XmlElement("paragraph")]);

      await (server.configuration.onStoreDocument as any)({
        documentName: `doc:${validDocId}`,
        document: docToStore,
      });

      expect(queries.length).toBe(2);
      expect(queries[0]?.text).toContain("UPDATE omc_core.documents");
      expect(queries[0]?.values?.[1]).toBe(validDocId);
      expect(Buffer.isBuffer(queries[0]?.values?.[0])).toBe(true);

      expect(queries[1]?.text).toContain("UPDATE omc_core.entities");
      expect(queries[1]?.values?.[0]).toBe(validDocId);
    });
  });
});
