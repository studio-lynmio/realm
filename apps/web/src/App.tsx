import { ConfigProvider } from "antd";
import { useMemo, useState } from "react";
import {
  type AuthSessionContext,
  GraphqlRealmClient,
  MockRealmClient,
  type RealmDataClient,
} from "./domain/client";
import { WorkbenchPage } from "./pages/WorkbenchPage";
import { REALM_ANTD_THEME } from "./ui/theme";

const DEFAULT_AUTH: AuthSessionContext = {
  role: "studio_director",
  sub: "local-dev-director",
  actorId: null,
  accessToken: null,
};

export interface AppProps {
  client?: RealmDataClient;
  auth?: AuthSessionContext;
  initialUseMock?: boolean;
}

export function App({
  client,
  auth = DEFAULT_AUTH,
  initialUseMock = false,
}: AppProps) {
  const [useMock, setUseMock] = useState(initialUseMock);

  const activeClient = useMemo<RealmDataClient>(() => {
    if (client) {
      return client;
    }
    return useMock ? new MockRealmClient() : new GraphqlRealmClient();
  }, [client, useMock]);

  return (
    <ConfigProvider theme={REALM_ANTD_THEME}>
      <WorkbenchPage
        client={activeClient}
        auth={auth}
        isMockMode={useMock}
        {...(client ? {} : { onToggleMockMode: setUseMock })}
      />
    </ConfigProvider>
  );
}

export default App;
