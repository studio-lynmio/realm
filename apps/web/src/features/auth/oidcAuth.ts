import { type User, UserManager, WebStorageStateStore } from "oidc-client-ts";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AuthSessionContext } from "../../domain/client";
import type { RoleTier } from "../../domain/types";
import type { RealmRuntimeConfig } from "./runtimeConfig";

function normalizeRoleAlias(raw: string): RoleTier | null {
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

function extractClaimRoles(raw: unknown): RoleTier[] {
  const roles: RoleTier[] = [];
  const pushEntry = (entry: string) => {
    const direct = normalizeRoleAlias(entry);
    if (direct) {
      roles.push(direct);
      return;
    }
    for (const part of entry.split(/[\s,]+/)) {
      const mapped = normalizeRoleAlias(part);
      if (mapped) {
        roles.push(mapped);
      }
    }
  };

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string") {
        pushEntry(item);
      }
    }
  } else if (typeof raw === "string") {
    for (const segment of raw.split(",")) {
      pushEntry(segment);
    }
  }
  return roles;
}

export function resolveRoleFromClaims(
  profile: Record<string, unknown> | undefined,
): RoleTier {
  if (!profile) {
    return "studio_anon";
  }
  const roles = new Set<RoleTier>([
    ...extractClaimRoles(profile.groups),
    ...extractClaimRoles(profile.roles),
  ]);
  if (roles.has("studio_admin")) {
    return "studio_admin";
  }
  if (roles.has("studio_director")) {
    return "studio_director";
  }
  if (roles.has("studio_artist")) {
    return "studio_artist";
  }
  return "studio_anon";
}

export type OidcAuthStatus =
  | "idle"
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "error";

export interface OidcAuthState {
  status: OidcAuthStatus;
  authSession: AuthSessionContext | null;
  userLabel: string | undefined;
  errorMessage: string | null;
  signIn: () => void;
  signOut: () => void;
}

function userToSession(user: User | null): {
  authSession: AuthSessionContext | null;
  userLabel: string | undefined;
} {
  if (!user || user.expired) {
    return { authSession: null, userLabel: undefined };
  }
  const profile = user.profile as unknown as Record<string, unknown>;
  const role = resolveRoleFromClaims(profile);
  const authSession: AuthSessionContext = {
    role,
    sub: user.profile.sub ?? null,
    actorId: null,
    accessToken: user.access_token || null,
  };
  const userLabel =
    (typeof profile.preferred_username === "string" &&
    profile.preferred_username.trim()
      ? profile.preferred_username.trim()
      : undefined) ??
    (typeof profile.name === "string" && profile.name.trim()
      ? profile.name.trim()
      : undefined) ??
    (typeof profile.email === "string" && profile.email.trim()
      ? profile.email.trim()
      : undefined) ??
    user.profile.sub ??
    undefined;

  return { authSession, userLabel };
}

export function useOidcAuth(config: RealmRuntimeConfig): OidcAuthState {
  const isOidc = config.authMode === "oidc";
  const authority = config.oidcAuthority;
  const clientId = config.oidcClientId;
  const hasRequiredConfig = Boolean(authority && clientId);

  const userManager = useMemo(() => {
    if (!isOidc || !authority || !clientId || typeof window === "undefined") {
      return null;
    }
    return new UserManager({
      authority,
      client_id: clientId,
      redirect_uri: `${window.location.origin}/auth/callback`,
      post_logout_redirect_uri: `${window.location.origin}/`,
      response_type: "code",
      scope: config.oidcScope ?? "openid profile email",
      automaticSilentRenew: true,
      userStore: new WebStorageStateStore({ store: window.sessionStorage }),
    });
  }, [isOidc, authority, clientId, config.oidcScope]);

  const [status, setStatus] = useState<OidcAuthStatus>(() => {
    if (!isOidc) return "idle";
    if (!hasRequiredConfig) return "error";
    return "loading";
  });
  const [authSession, setAuthSession] = useState<AuthSessionContext | null>(
    null,
  );
  const [userLabel, setUserLabel] = useState<string | undefined>(undefined);
  const [errorMessage, setErrorMessage] = useState<string | null>(() => {
    if (isOidc && !hasRequiredConfig) {
      return "OIDC configuration is incomplete: oidcAuthority and oidcClientId are required.";
    }
    return null;
  });

  useEffect(() => {
    if (!isOidc) {
      setStatus("idle");
      setAuthSession(null);
      setUserLabel(undefined);
      setErrorMessage(null);
      return;
    }
    if (!hasRequiredConfig || !userManager) {
      setStatus("error");
      setErrorMessage(
        "OIDC configuration is incomplete: oidcAuthority and oidcClientId are required.",
      );
      return;
    }

    let cancelled = false;

    const syncUser = (user: User | null) => {
      if (cancelled) return;
      const next = userToSession(user);
      if (next.authSession) {
        setAuthSession(next.authSession);
        setUserLabel(next.userLabel);
        setStatus("authenticated");
        setErrorMessage(null);
      } else {
        setAuthSession(null);
        setUserLabel(undefined);
        setStatus("unauthenticated");
      }
    };

    const handleUserLoaded = (user: User) => syncUser(user);
    const handleUserUnloaded = () => syncUser(null);
    const handleTokenExpired = () => syncUser(null);

    userManager.events.addUserLoaded(handleUserLoaded);
    userManager.events.addUserUnloaded(handleUserUnloaded);
    userManager.events.addAccessTokenExpired(handleTokenExpired);

    const init = async () => {
      setStatus("loading");
      try {
        if (
          typeof window !== "undefined" &&
          window.location.pathname === "/auth/callback"
        ) {
          const user = await userManager.signinRedirectCallback();
          const state = user.state as { returnTo?: unknown } | null | undefined;
          const returnTo =
            state && typeof state.returnTo === "string" && state.returnTo
              ? state.returnTo
              : "/";
          window.history.replaceState(null, "", returnTo);
          syncUser(user);
          return;
        }
        const existing = await userManager.getUser();
        syncUser(existing);
      } catch (err) {
        if (cancelled) return;
        setAuthSession(null);
        setUserLabel(undefined);
        setStatus("error");
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Failed to complete OIDC authentication.",
        );
      }
    };

    void init();

    return () => {
      cancelled = true;
      userManager.events.removeUserLoaded(handleUserLoaded);
      userManager.events.removeUserUnloaded(handleUserUnloaded);
      userManager.events.removeAccessTokenExpired(handleTokenExpired);
    };
  }, [isOidc, hasRequiredConfig, userManager]);

  const signIn = useCallback(() => {
    if (!userManager || typeof window === "undefined") {
      return;
    }
    void userManager.signinRedirect({
      state: {
        returnTo: `${window.location.pathname}${window.location.search}`,
      },
    });
  }, [userManager]);

  const signOut = useCallback(() => {
    if (!userManager) {
      return;
    }
    void userManager.signoutRedirect();
  }, [userManager]);

  return {
    status,
    authSession,
    userLabel,
    errorMessage,
    signIn,
    signOut,
  };
}
