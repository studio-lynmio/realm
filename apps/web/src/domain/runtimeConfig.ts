export interface RealmRuntimeConfig {
  authMode: "dev" | "oidc";
  oidcAuthority?: string;
  oidcClientId?: string;
  oidcScope?: string;
  apiBaseUrl?: string;
  collabWsUrl?: string;
}

function defaultRuntimeConfig(): RealmRuntimeConfig {
  return {
    authMode:
      typeof import.meta !== "undefined" && import.meta.env?.DEV
        ? "dev"
        : "oidc",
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
  const collabWsUrl = optionalNonEmptyString(obj.collabWsUrl);

  return {
    authMode,
    ...(oidcAuthority !== undefined ? { oidcAuthority } : {}),
    ...(oidcClientId !== undefined ? { oidcClientId } : {}),
    ...(oidcScope !== undefined ? { oidcScope } : {}),
    ...(apiBaseUrl !== undefined ? { apiBaseUrl } : {}),
    ...(collabWsUrl !== undefined ? { collabWsUrl } : {}),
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

export function resolveCollabWsUrl(
  config?: RealmRuntimeConfig | undefined,
): string | null {
  if (config?.collabWsUrl) {
    return config.collabWsUrl;
  }
  if (typeof window !== "undefined" && window.location) {
    if (config?.apiBaseUrl) {
      try {
        const url = new URL(config.apiBaseUrl, window.location.origin);
        const wsProto = url.protocol === "https:" ? "wss:" : "ws:";
        return `${wsProto}//${url.host}/collab`;
      } catch {
        // Fallback to window host below
      }
    }
    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${wsProto}//${window.location.host}/collab`;
  }
  return null;
}
