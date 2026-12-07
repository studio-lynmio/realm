import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App as AntdApp, ConfigProvider } from "antd";
import { useMemo, useState } from "react";
import {
  type AuthSessionContext,
  GraphqlRealmClient,
  type RealmDataClient,
} from "./domain/client";
import type { RoleTier } from "./domain/types";
import { WorkbenchPage } from "./pages/WorkbenchPage";
import { REALM_ANTD_THEME } from "./ui/theme";

const DEV_AUTH_PRESETS: Record<RoleTier, AuthSessionContext> = {
  studio_admin: {
    role: "studio_admin",
    sub: "dev-admin",
    actorId: null,
    accessToken: null,
  },
  studio_director: {
    role: "studio_director",
    sub: "dev-director",
    actorId: null,
    accessToken: null,
  },
  studio_artist: {
    role: "studio_artist",
    sub: "dev-artist-1",
    actorId: null,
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

export function App({ client, auth }: AppProps) {
  const [devRole, setDevRole] = useState<RoleTier>("studio_director");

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

  const activeAuth = auth ?? DEV_AUTH_PRESETS[devRole];

  const activeClient = useMemo<RealmDataClient>(
    () => client ?? new GraphqlRealmClient(),
    [client],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={REALM_ANTD_THEME}>
        <AntdApp>
          <WorkbenchPage
            client={activeClient}
            auth={activeAuth}
            {...(auth ? {} : { onChangeRole: setDevRole })}
          />
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>
  );
}

export default App;
