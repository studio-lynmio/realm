import { describe, expect, it } from "vitest";
import { resolveRoleFromClaims } from "../src/features/auth/oidcAuth";
import { parseRuntimeConfig } from "../src/features/auth/runtimeConfig";

describe("resolveRoleFromClaims", () => {
  it("enforces precedence studio_admin > studio_director > studio_artist > studio_anon", () => {
    expect(
      resolveRoleFromClaims({
        groups: ["studio_artist", "studio_director", "studio_admin"],
      }),
    ).toBe("studio_admin");

    expect(
      resolveRoleFromClaims({
        groups: ["studio_artist"],
        roles: ["studio_director"],
      }),
    ).toBe("studio_director");

    expect(
      resolveRoleFromClaims({
        roles: ["studio_artist"],
      }),
    ).toBe("studio_artist");
  });

  it("supports comma/space-separated string claims", () => {
    expect(
      resolveRoleFromClaims({
        groups: "other-group, studio_director",
      }),
    ).toBe("studio_director");

    expect(
      resolveRoleFromClaims({
        roles: "viewer studio_artist",
      }),
    ).toBe("studio_artist");
  });

  it("falls back to studio_anon for missing or unrecognized claims", () => {
    expect(resolveRoleFromClaims(undefined)).toBe("studio_anon");
    expect(resolveRoleFromClaims({})).toBe("studio_anon");
    expect(resolveRoleFromClaims({ groups: [], roles: "" })).toBe(
      "studio_anon",
    );
    expect(resolveRoleFromClaims({ groups: ["guest"] })).toBe("studio_anon");
  });
});

describe("parseRuntimeConfig", () => {
  it("parses valid oidc runtime config", () => {
    expect(
      parseRuntimeConfig({
        authMode: "oidc",
        oidcAuthority: "https://auth.lynmio.com/application/o/realm/",
        oidcClientId: "realm-web",
        oidcScope: "openid profile email groups",
        apiBaseUrl: "https://realm.lynmio.com",
      }),
    ).toEqual({
      authMode: "oidc",
      oidcAuthority: "https://auth.lynmio.com/application/o/realm/",
      oidcClientId: "realm-web",
      oidcScope: "openid profile email groups",
      apiBaseUrl: "https://realm.lynmio.com",
    });
  });

  it("parses valid dev runtime config", () => {
    expect(parseRuntimeConfig({ authMode: "dev" })).toEqual({
      authMode: "dev",
    });
  });

  it("falls back cleanly on malformed input", () => {
    const fallbackAuthMode = import.meta.env.DEV ? "dev" : "oidc";
    expect(parseRuntimeConfig(null)).toEqual({ authMode: fallbackAuthMode });
    expect(parseRuntimeConfig("invalid")).toEqual({
      authMode: fallbackAuthMode,
    });
    expect(
      parseRuntimeConfig({ authMode: "unknown", oidcClientId: "" }),
    ).toEqual({ authMode: fallbackAuthMode });
  });
});
