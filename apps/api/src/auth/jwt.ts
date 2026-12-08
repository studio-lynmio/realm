import {
  createRemoteJWKSet,
  type JWTPayload,
  type JWTVerifyGetKey,
  jwtVerify,
} from "jose";
import type { AppConfig } from "../config.js";

export type RealmRole =
  | "studio_admin"
  | "studio_director"
  | "studio_artist"
  | "studio_anon";

export const REALM_ROLES: readonly RealmRole[] = [
  "studio_admin",
  "studio_director",
  "studio_artist",
  "studio_anon",
];

const ROLE_PRECEDENCE: readonly RealmRole[] = [
  "studio_admin",
  "studio_director",
  "studio_artist",
  "studio_anon",
];

export interface AuthContext {
  authenticated: boolean;
  role: RealmRole;
  sub: string | null;
  groups: string[];
}

export class InvalidTokenError extends Error {
  readonly code = "invalid_token";

  constructor(message = "Invalid or expired bearer token") {
    super(message);
    this.name = "InvalidTokenError";
  }
}

export interface JwtVerifier {
  verifyBearerToken(token: string): Promise<AuthContext>;
  resolveFromHeaders(
    getHeader: (name: string) => string | undefined,
  ): Promise<AuthContext>;
}

export interface JwtVerifierOptions {
  config: Pick<
    AppConfig,
    "authMode" | "nodeEnv" | "oidcIssuer" | "oidcAudience" | "oidcJwksUri"
  >;
  jwks?: JWTVerifyGetKey;
}

export function isRealmRole(value: string): value is RealmRole {
  return (REALM_ROLES as readonly string[]).includes(value);
}

function normalizeRoleAlias(raw: string): RealmRole | null {
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (normalized === "studio_admin" || normalized === "studio_admins") {
    return "studio_admin";
  }
  if (normalized === "studio_director" || normalized === "studio_directors") {
    return "studio_director";
  }
  if (normalized === "studio_artist" || normalized === "studio_artists") {
    return "studio_artist";
  }
  if (normalized === "studio_anon") {
    return "studio_anon";
  }
  return null;
}

export function resolveHighestRole(groups: readonly string[]): RealmRole {
  const mapped = new Set<RealmRole>();
  for (const group of groups) {
    const role = normalizeRoleAlias(group);
    if (role) {
      mapped.add(role);
    }
  }
  for (const candidate of ROLE_PRECEDENCE) {
    if (mapped.has(candidate)) {
      return candidate;
    }
  }
  return "studio_anon";
}

function normalizeClaimStrings(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  }
  if (typeof value === "string") {
    return value
      .split(/[\s,]+/)
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  }
  return [];
}

export function extractGroups(payload: JWTPayload): string[] {
  const groups = normalizeClaimStrings(payload.groups);
  const roles = normalizeClaimStrings(payload.roles);
  const merged = new Set<string>([...groups, ...roles]);
  return [...merged];
}

export function anonymousAuthContext(): AuthContext {
  return {
    authenticated: false,
    role: "studio_anon",
    sub: null,
    groups: [],
  };
}

export function createJwtVerifier(options: JwtVerifierOptions): JwtVerifier {
  const { config } = options;
  let cachedRemoteJwks: JWTVerifyGetKey | undefined = options.jwks;

  function getJwks(): JWTVerifyGetKey {
    if (!cachedRemoteJwks) {
      cachedRemoteJwks = createRemoteJWKSet(new URL(config.oidcJwksUri));
    }
    return cachedRemoteJwks;
  }

  async function verifyBearerToken(token: string): Promise<AuthContext> {
    if (!token || token.trim().length === 0) {
      throw new InvalidTokenError("Empty bearer token");
    }

    try {
      const { payload } = await jwtVerify(token, getJwks(), {
        issuer: config.oidcIssuer,
        audience: config.oidcAudience,
      });

      if (typeof payload.sub !== "string" || payload.sub.trim().length === 0) {
        throw new InvalidTokenError("JWT missing required sub claim");
      }

      const groups = extractGroups(payload);
      const role = resolveHighestRole(groups);

      return {
        authenticated: true,
        role,
        sub: payload.sub.trim(),
        groups,
      };
    } catch (error) {
      if (error instanceof InvalidTokenError) {
        throw error;
      }
      throw new InvalidTokenError(
        error instanceof Error ? error.message : "JWT verification failed",
      );
    }
  }

  async function resolveFromHeaders(
    getHeader: (name: string) => string | undefined,
  ): Promise<AuthContext> {
    const authHeader = getHeader("authorization");

    if (authHeader !== undefined) {
      const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
      if (!match || !match[1]) {
        throw new InvalidTokenError("Malformed Authorization header");
      }
      return verifyBearerToken(match[1].trim());
    }

    if (config.nodeEnv !== "production" && config.authMode === "dev") {
      const devSub = getHeader("x-dev-sub")?.trim();
      const devRoleHeader = getHeader("x-dev-role")?.trim();

      if (devSub || devRoleHeader) {
        const role: RealmRole =
          devRoleHeader && isRealmRole(devRoleHeader)
            ? devRoleHeader
            : "studio_anon";
        const sub = devSub && devSub.length > 0 ? devSub : null;
        return {
          authenticated: sub !== null,
          role,
          sub,
          groups: role === "studio_anon" ? [] : [role],
        };
      }
    }

    return anonymousAuthContext();
  }

  return {
    verifyBearerToken,
    resolveFromHeaders,
  };
}
