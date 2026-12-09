import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App as AntdApp, Button, ConfigProvider } from "antd";
import { useEffect, useMemo, useState } from "react";
import {
  type AuthSessionContext,
  GraphqlRealmClient,
  type RealmDataClient,
} from "./domain/client";
import type { RoleTier } from "./domain/types";
import {
  type AccentColorPreset,
  loadAccentColor,
} from "./domain/userPreferences";
import { useOidcAuth } from "./features/auth/oidcAuth";
import {
  loadRuntimeConfig,
  type RealmRuntimeConfig,
  resolveCollabWsUrl,
} from "./features/auth/runtimeConfig";
import { WorkbenchPage } from "./pages/WorkbenchPage";
import { buildRealmAntdTheme } from "./ui/theme";

const DEV_AUTH_PRESETS: Record<RoleTier, AuthSessionContext> = {
  studio_admin: {
    role: "studio_admin",
    sub: "dev-admin",
    actorId: "10000000-0000-4000-8000-000000000001",
    accessToken: null,
  },
  studio_director: {
    role: "studio_director",
    sub: "dev-director",
    actorId: "10000000-0000-4000-8000-000000000002",
    accessToken: null,
  },
  studio_artist: {
    role: "studio_artist",
    sub: "dev-artist-1",
    actorId: "10000000-0000-4000-8000-000000000003",
    accessToken: null,
  },
  studio_anon: {
    role: "studio_anon",
    sub: null,
    actorId: null,
    accessToken: null,
  },
};

export interface AppProps {
  client?: RealmDataClient;
  auth?: AuthSessionContext;
}

const CENTERED_SHELL_STYLE = {
  minHeight: "100vh",
  backgroundColor: "var(--bg-canvas, #0c0c0c)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 24,
} as const;

const AUTH_CARD_STYLE = {
  width: "100%",
  maxWidth: 380,
  padding: "28px 24px",
  borderRadius: 8,
  backgroundColor: "#141414",
  border: "1px solid rgba(255, 255, 255, 0.1)",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 14,
  textAlign: "center",
} as const;

function RuntimeApp() {
  const [devRole, setDevRole] = useState<RoleTier>("studio_director");
  const [runtimeConfig, setRuntimeConfig] = useState<RealmRuntimeConfig | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    void loadRuntimeConfig().then((cfg) => {
      if (!cancelled) {
        setRuntimeConfig(cfg);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const oidc = useOidcAuth(runtimeConfig ?? { authMode: "dev" });

  const graphqlClient = useMemo(
    () => new GraphqlRealmClient(runtimeConfig?.apiBaseUrl ?? ""),
    [runtimeConfig?.apiBaseUrl],
  );

  const collabWsUrl = useMemo(
    () => resolveCollabWsUrl(runtimeConfig ?? undefined),
    [runtimeConfig],
  );

  if (!runtimeConfig) {
    return (
      <div style={CENTERED_SHELL_STYLE}>
        <span style={{ color: "var(--text-4)", fontSize: "var(--fs-pill)" }}>
          Loading Realm…
        </span>
      </div>
    );
  }

  if (runtimeConfig.authMode === "dev") {
    return (
      <WorkbenchPage
        client={graphqlClient}
        auth={DEV_AUTH_PRESETS[devRole]}
        onChangeRole={setDevRole}
        collabWsUrl={collabWsUrl}
      />
    );
  }

  if (oidc.status === "loading" || oidc.status === "idle") {
    return (
      <div style={CENTERED_SHELL_STYLE}>
        <span style={{ color: "var(--text-4)", fontSize: "var(--fs-pill)" }}>
          Signing in…
        </span>
      </div>
    );
  }

  if (oidc.status === "error") {
    return (
      <div style={CENTERED_SHELL_STYLE}>
        <div style={AUTH_CARD_STYLE}>
          <div
            style={{
              fontSize: "var(--fs-section)",
              fontWeight: 600,
              color: "var(--text-1)",
            }}
          >
            Realm · Studio Lynmio
          </div>
          <div
            style={{
              fontSize: "var(--fs-pill)",
              color: "#f87171",
              lineHeight: "20px",
            }}
          >
            {oidc.errorMessage ?? "Authentication configuration error."}
          </div>
        </div>
      </div>
    );
  }

  if (oidc.status === "unauthenticated" || !oidc.authSession) {
    return (
      <div style={CENTERED_SHELL_STYLE}>
        <div style={AUTH_CARD_STYLE}>
          <div
            style={{
              fontSize: "var(--fs-section)",
              fontWeight: 600,
              color: "var(--text-1)",
            }}
          >
            Realm · Studio Lynmio
          </div>
          <div
            style={{
              fontSize: "var(--fs-pill)",
              color: "var(--text-3)",
              lineHeight: "20px",
            }}
          >
            Sign in with your studio account to continue.
          </div>
          <Button type="primary" onClick={oidc.signIn} block>
            Sign in with Authentik
          </Button>
        </div>
      </div>
    );
  }

  return (
    <WorkbenchPage
      client={graphqlClient}
      auth={oidc.authSession}
      userLabel={oidc.userLabel}
      onSignOut={oidc.signOut}
      collabWsUrl={collabWsUrl}
    />
  );
}

export function App({ client, auth }: AppProps) {
  const [devRole, setDevRole] = useState<RoleTier>("studio_director");
  const [accent, setAccent] = useState<AccentColorPreset>(() =>
    loadAccentColor(),
  );

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--accent", accent.hex);
    root.style.setProperty("--accent-text-on", accent.textOn);
    root.style.setProperty("--accent-subtle", accent.subtle);
    root.style.setProperty("--accent-border", accent.border);

    const onAccentChange = () => {
      setAccent(loadAccentColor());
    };
    window.addEventListener("realm:accent-color-change", onAccentChange);
    window.addEventListener("storage", onAccentChange);
    return () => {
      window.removeEventListener("realm:accent-color-change", onAccentChange);
      window.removeEventListener("storage", onAccentChange);
    };
  }, [accent]);

  const antdTheme = useMemo(
    () => buildRealmAntdTheme(accent.hex, accent.textOn),
    [accent.hex, accent.textOn],
  );

  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      }),
    [],
  );

  const hasInjectedHarness = Boolean(client || auth);
  const injectedClient = useMemo<RealmDataClient>(
    () => client ?? new GraphqlRealmClient(),
    [client],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={antdTheme}>
        <AntdApp>
          {hasInjectedHarness ? (
            <WorkbenchPage
              client={injectedClient}
              auth={auth ?? DEV_AUTH_PRESETS[devRole]}
              {...(auth ? {} : { onChangeRole: setDevRole })}
            />
          ) : (
            <RuntimeApp />
          )}
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>
  );
}

export default App;
