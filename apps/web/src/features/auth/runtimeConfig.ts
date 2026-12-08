export interface RealmRuntimeConfig {
  authMode: "dev" | "oidc";
  oidcAuthority?: string;
  oidcClientId?: string;
  oidcScope?: string;
  apiBaseUrl?: string;
}

function defaultRuntimeConfig(): RealmRuntimeConfig {
  return {
    authMode: import.meta.env.DEV ? "dev" : "oidc",
  };
}

function optionalNonEmptyString(val: unknown): string | undefined {
  if (typeof val !== "string") {
    return undefined;
  }
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function parseRuntimeConfig(raw: unknown): RealmRuntimeConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return defaultRuntimeConfig();
  }
  const obj = raw as Record<string, unknown>;
  const authMode: "dev" | "oidc" =
    obj.authMode === "dev" || obj.authMode === "oidc"
      ? obj.authMode
      : defaultRuntimeConfig().authMode;

  const oidcAuthority = optionalNonEmptyString(obj.oidcAuthority);
  const oidcClientId = optionalNonEmptyString(obj.oidcClientId);
  const oidcScope = optionalNonEmptyString(obj.oidcScope);
  const apiBaseUrl = optionalNonEmptyString(obj.apiBaseUrl);

  return {
    authMode,
    ...(oidcAuthority !== undefined ? { oidcAuthority } : {}),
    ...(oidcClientId !== undefined ? { oidcClientId } : {}),
    ...(oidcScope !== undefined ? { oidcScope } : {}),
    ...(apiBaseUrl !== undefined ? { apiBaseUrl } : {}),
  };
}

export async function loadRuntimeConfig(): Promise<RealmRuntimeConfig> {
  if (typeof window === "undefined") {
    return defaultRuntimeConfig();
  }
  try {
    const res = await fetch("/runtime-config.json", { cache: "no-store" });
    if (!res.ok) {
      return defaultRuntimeConfig();
    }
    const json: unknown = await res.json();
    return parseRuntimeConfig(json);
  } catch {
    return defaultRuntimeConfig();
  }
}
