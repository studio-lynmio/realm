import { QueryClient, QueryClientContext, useQuery } from "@tanstack/react-query";
import { useContext } from "react";
import type {
  WorkflowAsyncJob,
  WorkflowConnectorCatalog,
} from "../../domain/bpmn/types";
import {
  fetchWorkflowConnectors,
  listWorkflowAsyncJobs,
} from "../../domain/bpmn/workflowClient";
import type { AuthSessionContext } from "../../domain/clients/clientTypes";

const fallbackQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
    },
  },
});

export function useWorkflowConnectors(
  auth: AuthSessionContext | undefined,
  enabled = true,
) {
  const existingClient = useContext(QueryClientContext);
  const queryClient = existingClient ?? fallbackQueryClient;

  return useQuery<WorkflowConnectorCatalog>(
    {
      queryKey: ["workflows", "connectors", auth?.role ?? "anon"],
      queryFn: () => {
        if (!auth) {
          return Promise.resolve({
            provider: "local",
            degraded: false,
            connectors: [],
          });
        }
        return fetchWorkflowConnectors(auth);
      },
      enabled: Boolean(auth) && enabled,
      staleTime: 60_000,
    },
    queryClient,
  );
}

export function useWorkflowAsyncJobs(
  instanceId: string | undefined,
  auth: AuthSessionContext | undefined,
  enabled = true,
) {
  const existingClient = useContext(QueryClientContext);
  const queryClient = existingClient ?? fallbackQueryClient;

  return useQuery<WorkflowAsyncJob[]>(
    {
      queryKey: ["workflows", "asyncJobs", instanceId ?? "none", auth?.role ?? "anon"],
      queryFn: () => {
        if (!instanceId || !auth) {
          return Promise.resolve([]);
        }
        return listWorkflowAsyncJobs(instanceId, auth);
      },
      enabled: Boolean(instanceId && auth) && enabled,
    },
    queryClient,
  );
}
