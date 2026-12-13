import { QueryClientContext } from "@tanstack/react-query";
import { useContext, useEffect, useState } from "react";
import type { AuthSessionContext } from "../../domain/client";
import type { RealmDataClient } from "../../domain/clients/clientTypes";
import { DEFAULT_HUMAN_TRANSITION_RULES } from "../../domain/stateMachine";
import type { TaskTransitionRule } from "../../domain/types";

export function useTaskTransitionRules(
  client: RealmDataClient,
  auth: AuthSessionContext,
): readonly TaskTransitionRule[] {
  const queryClient = useContext(QueryClientContext);
  const [rules, setRules] = useState<readonly TaskTransitionRule[]>(
    DEFAULT_HUMAN_TRANSITION_RULES,
  );

  useEffect(() => {
    if (!queryClient || typeof client.listTaskTransitionRules !== "function") {
      return;
    }
    let cancelled = false;
    void queryClient
      .fetchQuery({
        queryKey: ["taskTransitionRules", auth.role],
        queryFn: () => client.listTaskTransitionRules(auth),
        staleTime: 5 * 60_000,
      })
      .then((fetched) => {
        if (!cancelled && fetched && fetched.length > 0) {
          setRules(fetched);
        }
      })
      .catch(() => {
        // Fallback to static snapshot when offline or unmocked
      });
    return () => {
      cancelled = true;
    };
  }, [queryClient, client, auth]);

  return rules;
}
