import { makePgService } from "@dataplan/pg/adaptors/pg";
import { PgSimplifyInflectionPreset } from "@graphile/simplify-inflection";
import { GraphQLError, NoSchemaIntrospectionCustomRule } from "grafast/graphql";
import { defaultMaskError } from "grafserv";
import type { Context as HonoContext } from "hono";
import type { Pool } from "pg";
import { PostGraphileAmberPreset } from "postgraphile/presets/amber";
import { type AuthContext, anonymousAuthContext } from "./auth/jwt.js";
import type { NodeEnv } from "./config.js";

export interface AppHonoVariables {
  auth: AuthContext;
}

export interface AppHonoEnv {
  Variables: AppHonoVariables;
}

export interface PostGraphileConfigOptions {
  nodeEnv: NodeEnv;
  pool?: Pool;
  connectionString?: string;
}

export function authToPgSettings(auth: AuthContext): Record<string, string> {
  return {
    role: auth.role,
    "jwt.claims.sub": auth.sub ?? "",
    "jwt.claims.groups": JSON.stringify(auth.groups),
  };
}

function extractAuthFromRequestContext(
  requestContext: Grafast.RequestContext,
): AuthContext {
  const honoCtx = requestContext.honov4?.ctx as
    | HonoContext<AppHonoEnv>
    | undefined;
  const auth = honoCtx?.get("auth");
  return auth ?? anonymousAuthContext();
}

export const DisableIntrospectionPlugin: GraphileConfig.Plugin = {
  name: "RealmDisableIntrospectionPlugin",
  version: "1.0.0",
  description:
    "Disables GraphQL schema introspection in production environments.",
  grafserv: {
    middleware: {
      setPreset(next, event) {
        if (!event.validationRules.includes(NoSchemaIntrospectionCustomRule)) {
          event.validationRules.push(NoSchemaIntrospectionCustomRule);
        }
        return next();
      },
    },
  },
};

const DOMAIN_PG_ERROR_CODES = new Set([
  "42501",
  "22023",
  "23514",
  "23505",
  "23503",
  "P0002",
]);

function extractPgError(
  err: unknown,
): { code: string; message: string } | null {
  if (!err || typeof err !== "object") {
    return null;
  }
  const candidate = err as {
    code?: unknown;
    message?: unknown;
    cause?: unknown;
  };
  if (
    typeof candidate.code === "string" &&
    typeof candidate.message === "string"
  ) {
    return { code: candidate.code, message: candidate.message };
  }
  if (candidate.cause && typeof candidate.cause === "object") {
    const cause = candidate.cause as { code?: unknown; message?: unknown };
    if (typeof cause.code === "string") {
      const msg =
        typeof cause.message === "string"
          ? cause.message
          : typeof candidate.message === "string"
            ? candidate.message
            : "";
      return { code: cause.code, message: msg };
    }
  }
  return null;
}

export function realmMaskError(error: GraphQLError): GraphQLError {
  const pgErr = extractPgError(error.originalError);
  if (pgErr && DOMAIN_PG_ERROR_CODES.has(pgErr.code)) {
    return new GraphQLError(pgErr.message, {
      ...(error.nodes !== undefined ? { nodes: error.nodes } : {}),
      ...(error.source !== undefined ? { source: error.source } : {}),
      ...(error.positions !== undefined ? { positions: error.positions } : {}),
      ...(error.path !== undefined ? { path: error.path } : {}),
      ...(error.originalError !== undefined
        ? { originalError: error.originalError }
        : {}),
      extensions: { code: pgErr.code },
    });
  }
  return defaultMaskError(error);
}

export function buildPostGraphilePreset(
  options: PostGraphileConfigOptions,
): GraphileConfig.Preset {
  const isProd = options.nodeEnv === "production";

  const pgServiceOptions: Parameters<typeof makePgService>[0] = {
    schemas: ["api"],
    pubsub: false,
    pgSettings(requestContext) {
      const auth = extractAuthFromRequestContext(requestContext);
      return authToPgSettings(auth);
    },
  };

  if (options.pool) {
    pgServiceOptions.pool = options.pool;
  } else if (options.connectionString) {
    pgServiceOptions.connectionString = options.connectionString;
  }

  const preset: GraphileConfig.Preset = {
    extends: [PostGraphileAmberPreset, PgSimplifyInflectionPreset],
    plugins: isProd ? [DisableIntrospectionPlugin] : [],
    pgServices: [makePgService(pgServiceOptions)],
    schema: {
      defaultBehavior: "+list",
    },
    grafserv: {
      graphqlPath: "/graphql",
      graphqlOverGET: false,
      graphiql: !isProd,
      graphiqlOnGraphQLGET: !isProd,
      watch: false,
      maskError: realmMaskError,
    },
  };

  return preset;
}
