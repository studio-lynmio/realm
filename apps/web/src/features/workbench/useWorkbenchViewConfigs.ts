import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type { TaskVisibilityFilter } from "../../domain/taskAvailability";
import type { TaskGroupBy } from "../../domain/taskTree";
import type { SavedViewConfig, ViewConfigRecord } from "../../domain/types";
import {
  findPerspective,
  type WorkDomainId,
} from "../../domain/workbenchLenses";
import type { SubtasksDisplayMode } from "../../ui/ViewTopBar";
import type { CoreKind } from "../CreateEntityModal";
import type { ViewMode } from "./useWorkbenchUrlState";

function normalizeConfig(
  raw: SavedViewConfig | undefined,
  defaults: Required<SavedViewConfig>,
): Required<SavedViewConfig> {
  return {
    viewMode: raw?.viewMode ?? defaults.viewMode,
    groupBy: raw?.groupBy ?? defaults.groupBy,
    visibility: raw?.visibility ?? defaults.visibility,
    subtasksDisplayMode:
      raw?.subtasksDisplayMode ?? defaults.subtasksDisplayMode,
    showArchived: raw?.showArchived ?? defaults.showArchived,
    dimUnavailable: raw?.dimUnavailable ?? defaults.dimUnavailable,
    showNotes: raw?.showNotes ?? defaults.showNotes,
  };
}

function configsEqual(
  a: Required<SavedViewConfig>,
  b: Required<SavedViewConfig>,
): boolean {
  return (
    a.viewMode === b.viewMode &&
    a.groupBy === b.groupBy &&
    a.visibility === b.visibility &&
    a.subtasksDisplayMode === b.subtasksDisplayMode &&
    a.showArchived === b.showArchived &&
    a.dimUnavailable === b.dimUnavailable &&
    a.showNotes === b.showNotes
  );
}

export function useWorkbenchViewConfigs(params: {
  client: RealmDataClient;
  auth: AuthSessionContext;
  activeDomain: WorkDomainId;
  activePerspectiveId: string;
  selectedContextId: string | null;
  activeKind: CoreKind;
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  groupBy: TaskGroupBy;
  setGroupBy: (groupBy: TaskGroupBy) => void;
  visibility: TaskVisibilityFilter;
  setVisibility: (visibility: TaskVisibilityFilter) => void;
  subtasksDisplayMode: SubtasksDisplayMode;
  setSubtasksDisplayMode: (mode: SubtasksDisplayMode) => void;
  showArchived: boolean;
  setShowArchived: (show: boolean) => void;
  dimUnavailable: boolean;
  setDimUnavailable: (dim: boolean) => void;
  showNotes: boolean;
  setShowNotes: (show: boolean) => void;
}) {
  const {
    client,
    auth,
    activeDomain,
    activePerspectiveId,
    selectedContextId,
    activeKind,
    viewMode,
    setViewMode,
    groupBy,
    setGroupBy,
    visibility,
    setVisibility,
    subtasksDisplayMode,
    setSubtasksDisplayMode,
    showArchived,
    setShowArchived,
    dimUnavailable,
    setDimUnavailable,
    showNotes,
    setShowNotes,
  } = params;

  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => ["view-configs", auth.role, auth.sub] as const,
    [auth.role, auth.sub],
  );

  const { data: viewConfigs = [], isFetched } = useQuery<ViewConfigRecord[]>({
    queryKey,
    queryFn: () => client.listViewConfigs(auth),
  });

  const scopeKey = selectedContextId
    ? `context:${selectedContextId}`
    : `${activeDomain}:${activePerspectiveId}`;

  const savedRecord = useMemo(
    () => viewConfigs.find((vc) => vc.scopeKey === scopeKey) ?? null,
    [viewConfigs, scopeKey],
  );

  const defaultViewMode: ViewMode = useMemo(() => {
    if (selectedContextId) return "outliner";
    const spec = findPerspective(activeDomain, activePerspectiveId);
    if (spec?.status === "ready" && spec.target?.view) {
      return spec.target.view;
    }
    return activeKind === "task" || activeKind === "context"
      ? "outliner"
      : "grid";
  }, [activeDomain, activePerspectiveId, activeKind, selectedContextId]);

  const defaults = useMemo<Required<SavedViewConfig>>(
    () => ({
      viewMode: defaultViewMode,
      groupBy: "status",
      visibility: "remaining",
      subtasksDisplayMode: "expanded",
      showArchived: false,
      dimUnavailable: true,
      showNotes: true,
    }),
    [defaultViewMode],
  );

  const baseline = useMemo(
    () => normalizeConfig(savedRecord?.config, defaults),
    [savedRecord, defaults],
  );

  const currentConfig = useMemo<Required<SavedViewConfig>>(
    () => ({
      viewMode,
      groupBy,
      visibility,
      subtasksDisplayMode,
      showArchived,
      dimUnavailable,
      showNotes,
    }),
    [
      viewMode,
      groupBy,
      visibility,
      subtasksDisplayMode,
      showArchived,
      dimUnavailable,
      showNotes,
    ],
  );

  const isDirty = useMemo(
    () => !configsEqual(currentConfig, baseline),
    [currentConfig, baseline],
  );
  const autosave = savedRecord?.autosave ?? false;

  const upsertMutation = useMutation({
    mutationFn: ({
      key,
      config,
      nextAutosave,
    }: {
      key: string;
      config: SavedViewConfig;
      nextAutosave?: boolean | undefined;
    }) => client.upsertViewConfig(key, config, nextAutosave, auth),
    onSuccess: (saved) => {
      queryClient.setQueryData<ViewConfigRecord[]>(queryKey, (prev = []) => {
        const idx = prev.findIndex((item) => item.scopeKey === saved.scopeKey);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = saved;
          return next;
        }
        return [...prev, saved];
      });
    },
  });

  const hydratedScopeRef = useRef<string | null>(null);
  const isInitialMountRef = useRef(true);
  const skipNextAutosaveRef = useRef(false);

  const applyConfig = useCallback(
    (cfg: Required<SavedViewConfig>, respectUrlOnInitialMount: boolean) => {
      const search =
        respectUrlOnInitialMount && typeof window !== "undefined"
          ? new URLSearchParams(window.location.search)
          : null;
      skipNextAutosaveRef.current = true;
      if (!search?.has("view")) {
        setViewMode(cfg.viewMode as ViewMode);
      }
      if (!search?.has("groupBy")) {
        setGroupBy(cfg.groupBy as TaskGroupBy);
      }
      if (!search?.has("visibility")) {
        setVisibility(cfg.visibility as TaskVisibilityFilter);
      }
      setSubtasksDisplayMode(cfg.subtasksDisplayMode as SubtasksDisplayMode);
      if (!search?.has("showArchived")) {
        setShowArchived(cfg.showArchived);
      }
      setDimUnavailable(cfg.dimUnavailable);
      setShowNotes(cfg.showNotes);
    },
    [
      setDimUnavailable,
      setGroupBy,
      setShowArchived,
      setShowNotes,
      setSubtasksDisplayMode,
      setViewMode,
      setVisibility,
    ],
  );

  useEffect(() => {
    if (!isFetched) {
      return;
    }
    if (hydratedScopeRef.current === scopeKey) {
      return;
    }
    hydratedScopeRef.current = scopeKey;
    const isInitial = isInitialMountRef.current;
    isInitialMountRef.current = false;

    if (savedRecord) {
      applyConfig(normalizeConfig(savedRecord.config, defaults), isInitial);
    } else if (!isInitial) {
      applyConfig(defaults, false);
    }
  }, [applyConfig, defaults, isFetched, savedRecord, scopeKey]);

  const debounceRef = useRef<number | null>(null);
  useEffect(() => {
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }
    if (!autosave || !isDirty || auth.role === "studio_anon") {
      return;
    }
    if (typeof window === "undefined") {
      return;
    }
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      upsertMutation.mutate({
        key: scopeKey,
        config: currentConfig,
      });
    }, 400);
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [auth.role, autosave, currentConfig, isDirty, scopeKey, upsertMutation]);

  const saveCurrentView = useCallback(() => {
    if (auth.role === "studio_anon") {
      return;
    }
    upsertMutation.mutate({
      key: scopeKey,
      config: currentConfig,
    });
  }, [auth.role, currentConfig, scopeKey, upsertMutation]);

  const toggleAutosave = useCallback(() => {
    if (auth.role === "studio_anon") {
      return;
    }
    upsertMutation.mutate({
      key: scopeKey,
      config: currentConfig,
      nextAutosave: !autosave,
    });
  }, [auth.role, autosave, currentConfig, scopeKey, upsertMutation]);

  const revertCurrentView = useCallback(() => {
    applyConfig(baseline, false);
  }, [applyConfig, baseline]);

  return {
    scopeKey,
    isDirty,
    autosave,
    saveCurrentView,
    toggleAutosave,
    revertCurrentView,
  };
}
