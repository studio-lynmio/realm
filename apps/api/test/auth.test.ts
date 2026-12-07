import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import {
  createJwtVerifier,
  InvalidTokenError,
  resolveHighestRole,
} from "../src/auth/jwt.js";
import { loadConfig } from "../src/config.js";
import { authToPgSettings } from "../src/postgraphile.config.js";

describe("config and JWT auth", () => {
  const issuer = "https://auth.studio.lynmio.local/application/o/realm/";
  const audience = "realm";

  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;

  beforeAll(async () => {
    const pair = await generateKeyPair("RS256");
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    publicJwk.kid = "test-key-1";
    publicJwk.use = "sig";
    publicJwk.alg = "RS256";
    jwks = createLocalJWKSet({ keys: [publicJwk] });
  });

  async function signToken(
    claims: Record<string, unknown>,
    options: {
      sub?: string;
      iss?: string;
      aud?: string;
      exp?: string | number;
      kid?: string;
    } = {},
  ): Promise<string> {
    let builder = new SignJWT(claims).setProtectedHeader({
      alg: "RS256",
      kid: options.kid ?? "test-key-1",
    });

    if (options.sub !== undefined) {
      builder = builder.setSubject(options.sub);
    }
    builder = builder.setIssuer(options.iss ?? issuer);
    builder = builder.setAudience(options.aud ?? audience);
    builder = builder.setIssuedAt();
    builder = builder.setExpirationTime(options.exp ?? "5m");
    return builder.sign(privateKey);
  }

  it("maps groups/roles to highest PostgreSQL role", () => {
    expect(resolveHighestRole([])).toBe("studio_anon");
    expect(resolveHighestRole(["viewer", "studio_anon"])).toBe("studio_anon");
    expect(resolveHighestRole(["studio_artist", "studio_anon"])).toBe(
      "studio_artist",
    );
    expect(resolveHighestRole(["studio_artist", "studio_director"])).toBe(
      "studio_director",
    );
    expect(
      resolveHighestRole(["studio_artist", "studio_director", "studio_admin"]),
    ).toBe("studio_admin");
  });

  it("rejects AUTH_MODE=dev in production config", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        AUTH_MODE: "dev",
      }),
    ).toThrow(/forbidden/i);
  });

  it("returns studio_anon when Authorization header is missing", async () => {
    const config = loadConfig({
      NODE_ENV: "test",
      AUTH_MODE: "oidc",
      OIDC_ISSUER: issuer,
      OIDC_AUDIENCE: audience,
    });
    const verifier = createJwtVerifier({ config, jwks });

    const auth = await verifier.resolveFromHeaders(() => undefined);
    expect(auth).toEqual({
      authenticated: false,
      role: "studio_anon",
      sub: null,
      groups: [],
    });
    expect(authToPgSettings(auth)).toEqual({
      role: "studio_anon",
      "jwt.claims.sub": "",
      "jwt.claims.groups": "[]",
    });
  });

  it("verifies valid JWTs and produces transaction-scoped pgSettings", async () => {
    const config = loadConfig({
      NODE_ENV: "test",
      AUTH_MODE: "oidc",
      OIDC_ISSUER: issuer,
      OIDC_AUDIENCE: audience,
    });
    const verifier = createJwtVerifier({ config, jwks });

    const token = await signToken(
      { groups: ["studio_artist", "studio_director"] },
      { sub: "user-director-1" },
    );

    const auth = await verifier.resolveFromHeaders((name) =>
      name === "authorization" ? `Bearer ${token}` : undefined,
    );

    expect(auth).toEqual({
      authenticated: true,
      role: "studio_director",
      sub: "user-director-1",
      groups: ["studio_artist", "studio_director"],
    });
    expect(authToPgSettings(auth)).toEqual({
      role: "studio_director",
      "jwt.claims.sub": "user-director-1",
      "jwt.claims.groups": JSON.stringify(["studio_artist", "studio_director"]),
    });
  });

  it("rejects invalid, expired, wrong-issuer, wrong-audience, and sub-less tokens", async () => {
    const config = loadConfig({
      NODE_ENV: "test",
      AUTH_MODE: "oidc",
      OIDC_ISSUER: issuer,
      OIDC_AUDIENCE: audience,
    });
    const verifier = createJwtVerifier({ config, jwks });

    const expiredToken = await signToken(
      { groups: ["studio_artist"] },
      { sub: "u1", exp: Math.floor(Date.now() / 1000) - 60 },
    );
    const wrongIssuerToken = await signToken(
      { groups: ["studio_artist"] },
      { sub: "u1", iss: "https://evil.example/" },
    );
    const wrongAudToken = await signToken(
      { groups: ["studio_artist"] },
      { sub: "u1", aud: "other-app" },
    );
    const noSubToken = await signToken({ groups: ["studio_artist"] });

    for (const badHeader of [
      "Basic dXNlcjpwYXNz",
      "Bearer ",
      "Bearer not-a-jwt",
      `Bearer ${expiredToken}`,
      `Bearer ${wrongIssuerToken}`,
      `Bearer ${wrongAudToken}`,
      `Bearer ${noSubToken}`,
    ]) {
      await expect(
        verifier.resolveFromHeaders((name) =>
          name === "authorization" ? badHeader : undefined,
        ),
      ).rejects.toBeInstanceOf(InvalidTokenError);
    }
  });

  it("supports x-dev-* headers only in dev mode and still strictly verifies Bearer tokens", async () => {
    const devConfig = loadConfig({
      NODE_ENV: "development",
      AUTH_MODE: "dev",
      OIDC_ISSUER: issuer,
      OIDC_AUDIENCE: audience,
    });
    const devVerifier = createJwtVerifier({ config: devConfig, jwks });

    const devAuth = await devVerifier.resolveFromHeaders((name) => {
      if (name === "x-dev-sub") return "dev-artist-1";
      if (name === "x-dev-role") return "studio_artist";
      return undefined;
    });
    expect(devAuth).toEqual({
      authenticated: true,
      role: "studio_artist",
      sub: "dev-artist-1",
      groups: ["studio_artist"],
    });

    await expect(
      devVerifier.resolveFromHeaders((name) =>
        name === "authorization" ? "Bearer malformed.jwt.token" : undefined,
      ),
    ).rejects.toBeInstanceOf(InvalidTokenError);

    const prodConfig = loadConfig({
      NODE_ENV: "production",
      AUTH_MODE: "oidc",
      OIDC_ISSUER: issuer,
      OIDC_AUDIENCE: audience,
    });
    const prodVerifier = createJwtVerifier({ config: prodConfig, jwks });
    const prodAuth = await prodVerifier.resolveFromHeaders((name) => {
      if (name === "x-dev-sub") return "dev-artist-1";
      if (name === "x-dev-role") return "studio_admin";
      return undefined;
    });
    expect(prodAuth.authenticated).toBe(false);
    expect(prodAuth.role).toBe("studio_anon");
  });
});
