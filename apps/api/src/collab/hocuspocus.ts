import {
  type ConnectionConfiguration,
  Hocuspocus,
  type onLoadDocumentPayload,
  type onStoreDocumentPayload,
} from "@hocuspocus/server";
import * as Y from "yjs";
import {
  type AuthContext,
  InvalidTokenError,
  isRealmRole,
  type JwtVerifier,
  type RealmRole,
} from "../auth/jwt.js";
import type { AppConfig } from "../config.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CollabPool {
  query<R = any>(text: string, values?: unknown[]): Promise<{ rows: R[] }>;
}

export interface CollabServerDeps {
  pool: CollabPool;
  jwtVerifier: JwtVerifier;
  config?: Pick<AppConfig, "nodeEnv" | "authMode"> | undefined;
}

export interface CollabConnectionContext {
  auth?: AuthContext;
}

export function parseDocEntityId(documentName: string): string {
  const stripped = documentName.startsWith("doc:")
    ? documentName.slice(4)
    : documentName;
  if (!UUID_REGEX.test(stripped)) {
    throw new Error(`Invalid document ID format: "${documentName}"`);
  }
  return stripped;
}

export function createCollabServer(deps: CollabServerDeps): Hocuspocus {
  const { pool, jwtVerifier, config } = deps;

  const server = new Hocuspocus({
    debounce: 3000,
    maxDebounce: 10000,

    async onAuthenticate(data: {
      token: string;
      request: any;
      requestHeaders?: any;
      connectionConfig: ConnectionConfiguration;
      context: CollabConnectionContext;
      documentName: string;
    }) {
      let auth: AuthContext;
      const rawToken = data.token?.trim();

      if (rawToken && rawToken.length > 0) {
        const token = rawToken.replace(/^Bearer\s+/i, "");
        try {
          auth = await jwtVerifier.verifyBearerToken(token);
        } catch (error) {
          // Dev mode fallback for local sandbox / test tokens
          if (config?.authMode === "dev" && config.nodeEnv !== "production") {
            const role: RealmRole = isRealmRole(token)
              ? token
              : "studio_artist";
            auth = {
              authenticated: true,
              role,
              sub: token,
              groups: [role],
            };
          } else {
            throw error instanceof Error ? error : new InvalidTokenError();
          }
        }
      } else {
        const getHeader = (name: string): string | undefined => {
          const headers = data.requestHeaders ?? data.request?.headers ?? {};
          const val = headers[name.toLowerCase()] ?? headers[name];
          return Array.isArray(val) ? val[0] : val;
        };
        auth = await jwtVerifier.resolveFromHeaders(getHeader);
      }

      // Anonymous / guest users have read-only access
      if (auth.role === "studio_anon") {
        data.connectionConfig.readOnly = true;
      }

      data.context.auth = auth;
      return auth;
    },

    async onLoadDocument(data: onLoadDocumentPayload<CollabConnectionContext>) {
      const entityId = parseDocEntityId(data.documentName);

      const result = await pool.query<{
        yjs_state: Buffer | Uint8Array | null;
      }>(
        `SELECT d.yjs_state
         FROM omc_core.documents d
         JOIN omc_core.entities e ON e.id = d.entity_id
         WHERE d.entity_id = $1 AND e.deleted_at IS NULL`,
        [entityId],
      );

      const firstRow = result.rows[0];
      if (!firstRow) {
        throw new Error(`Document not found: ${entityId}`);
      }

      const yjsState = firstRow.yjs_state;
      if (yjsState && yjsState.length > 0) {
        Y.applyUpdate(data.document, new Uint8Array(yjsState));
      }

      return data.document;
    },

    async onStoreDocument(
      data: onStoreDocumentPayload<CollabConnectionContext>,
    ) {
      let entityId: string;
      try {
        entityId = parseDocEntityId(data.documentName);
      } catch {
        return;
      }

      const update = Y.encodeStateAsUpdate(data.document);
      const updateBuffer = Buffer.from(update);

      await pool.query(
        `UPDATE omc_core.documents
         SET yjs_state = $1
         WHERE entity_id = $2`,
        [updateBuffer, entityId],
      );

      await pool.query(
        `UPDATE omc_core.entities
         SET updated_at = now()
         WHERE id = $1`,
        [entityId],
      );
    },
  });

  return server;
}
