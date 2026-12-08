import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type { TaskVisibilityFilter } from "../../domain/taskAvailability";
import type { TaskGroupBy } from "../../domain/taskTree";
import type { SavedViewConfig, ViewConfigRecord } from "../../domain/types";
import {
  buildGlobalColumnPresetsScopeKey,
  buildLegacyViewScopeKey,
  buildViewScopeKey,
  copyViewOptionsToClipboard,
  type GlobalColumnPreset,
  normalizeViewSettings,
  readViewOptionsClipboard,
  resolveGlobalColumnPresets,
  type ViewOptions,
} from "../../domain/viewSettings";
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
  const showDescriptions =
    raw?.showDescriptions !== undefined
      ? Boolean(raw.showDescriptions)
      : raw?.showNotes !== undefined
        ? Boolean(raw.showNotes)
        : defaults.showDescriptions;

  return {
    viewMode: raw?.viewMode ?? defaults.viewMode,
    groupBy: raw?.groupBy ?? defaults.groupBy,
    visibility: raw?.visibility ?? defaults.visibility,
    subtasksDisplayMode:
      raw?.subtasksDisplayMode ?? defaults.subtasksDisplayMode,
    showArchived: raw?.showArchived ?? defaults.showArchived,
    showClosed: raw?.showClosed ?? defaults.showClosed,
    dimUnavailable: raw?.dimUnavailable ?? defaults.dimUnavailable,
    showNotes: showDescriptions,
    showDescriptions,
    showContextBadge: raw?.showContextBadge ?? defaults.showContextBadge,
    showDependencyBadges:
      raw?.showDependencyBadges ?? defaults.showDependencyBadges,
    showSubtaskBadge: raw?.showSubtaskBadge ?? defaults.showSubtaskBadge,
    columnPresetId: raw?.columnPresetId ?? defaults.columnPresetId,
  };
}

function configsEqual(
  a: Required<SavedViewConfig>,
  b: Required<SavedViewConfig>,
): boolean {
  return (
    a.groupBy === b.groupBy &&
    a.visibility === b.visibility &&
    a.showArchived === b.showArchived &&
    a.showClosed === b.showClosed &&
    a.dimUnavailable === b.dimUnavailable &&
    a.showDescriptions === b.showDescriptions &&
    a.showContextBadge === b.showContextBadge &&
    a.showDependencyBadges === b.showDependencyBadges &&
    a.showSubtaskBadge === b.showSubtaskBadge &&
    a.columnPresetId === b.columnPresetId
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
  showClosed: boolean;
  setShowClosed: (show: boolean) => void;
  dimUnavailable: boolean;
  setDimUnavailable: (dim: boolean) => void;
  showNotes: boolean;
  setShowNotes: (show: boolean) => void;
  showContextBadge: boolean;
  setShowContextBadge: (show: boolean) => void;
  showDependencyBadges: boolean;
  setShowDependencyBadges: (show: boolean) => void;
  showSubtaskBadge: boolean;
  setShowSubtaskBadge: (show: boolean) => void;
  columnPresetId: string;
  setColumnPresetId: (id: string) => void;
}) {
  const {
    client,
    auth,
    activeDomain,
    activePerspectiveId,
    selectedContextId,
    activeKind,
    viewMode,
    groupBy,
    setGroupBy,
    visibility,
    setVisibility,
    subtasksDisplayMode,
    setSubtasksDisplayMode,
    showArchived,
    setShowArchived,
    showClosed,
    setShowClosed,
    dimUnavailable,
    setDimUnavailable,
    showNotes,
    setShowNotes,
    showContextBadge,
    setShowContextBadge,
    showDependencyBadges,
    setShowDependencyBadges,
    showSubtaskBadge,
    setShowSubtaskBadge,
    columnPresetId,
    setColumnPresetId,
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

  const modernScopeKey = buildViewScopeKey(
    activeDomain,
    activePerspectiveId,
    selectedContextId,
    viewMode,
  );
  const legacyScopeKey = buildLegacyViewScopeKey(
    activeDomain,
    activePerspectiveId,
    selectedContextId,
  );

  const scopeKey = modernScopeKey;

  const savedRecord = useMemo(
    () =>
      viewConfigs.find((vc) => vc.scopeKey === modernScopeKey) ??
      viewConfigs.find((vc) => vc.scopeKey === legacyScopeKey) ??
      null,
    [viewConfigs, modernScopeKey, legacyScopeKey],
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
      showClosed: false,
      dimUnavailable: true,
      showNotes: false,
      showDescriptions: false,
      showContextBadge: true,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      columnPresetId: "default",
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
      showClosed,
      dimUnavailable,
      showNotes,
      showDescriptions: showNotes,
      showContextBadge,
      showDependencyBadges,
      showSubtaskBadge,
      columnPresetId,
    }),
    [
      viewMode,
      groupBy,
      visibility,
      subtasksDisplayMode,
      showArchived,
      showClosed,
      dimUnavailable,
      showNotes,
      showContextBadge,
      showDependencyBadges,
      showSubtaskBadge,
      columnPresetId,
    ],
  );

  const currentViewOptions = useMemo<ViewOptions>(
    () => ({
      groupBy,
      visibility,
      showArchived,
      showClosed,
      showDescriptions: showNotes,
      showContextBadge,
      showDependencyBadges,
      showSubtaskBadge,
      dimUnavailable,
    }),
    [
      groupBy,
      visibility,
      showArchived,
      showClosed,
      showNotes,
      showContextBadge,
      showDependencyBadges,
      showSubtaskBadge,
      dimUnavailable,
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
      if (!search?.has("showClosed")) {
        setShowClosed(cfg.showClosed);
      }
      setDimUnavailable(cfg.dimUnavailable);
      setShowNotes(cfg.showDescriptions);
      setShowContextBadge(cfg.showContextBadge);
      setShowDependencyBadges(cfg.showDependencyBadges);
      setShowSubtaskBadge(cfg.showSubtaskBadge);
      setColumnPresetId(cfg.columnPresetId);
    },
    [
      setColumnPresetId,
      setDimUnavailable,
      setGroupBy,
      setShowArchived,
      setShowClosed,
      setShowContextBadge,
      setShowDependencyBadges,
      setShowNotes,
      setShowSubtaskBadge,
      setSubtasksDisplayMode,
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

  // Global Column Presets (Track 2)
  const globalColumnPresets = useMemo(
    () => resolveGlobalColumnPresets(viewConfigs, viewMode),
    [viewConfigs, viewMode],
  );

  const activeColumnPreset = useMemo(() => {
    return (
      globalColumnPresets.find((p) => p.id === columnPresetId) ??
      globalColumnPresets[0] ?? {
        id: "default",
        name: "Default",
        visibleColumns: ["status", "priority", "dates", "source"],
      }
    );
  }, [globalColumnPresets, columnPresetId]);

  const visibleColumns = useMemo(
    () => activeColumnPreset.visibleColumns,
    [activeColumnPreset.visibleColumns],
  );

  const toggleColumnOnActivePreset = useCallback(
    async (columnId: string) => {
      if (auth.role === "studio_anon") return;
      const nextPresets = globalColumnPresets.map((preset) => {
        if (preset.id !== activeColumnPreset.id) return preset;
        const exists = preset.visibleColumns.includes(columnId);
        const nextVisible = exists
          ? preset.visibleColumns.filter((c) => c !== columnId)
          : [...preset.visibleColumns, columnId];
        return { ...preset, visibleColumns: nextVisible };
      });
      await upsertMutation.mutateAsync({
        key: buildGlobalColumnPresetsScopeKey(viewMode),
        config: { presets: nextPresets } as unknown as SavedViewConfig,
      });
    },
    [
      activeColumnPreset.id,
      auth.role,
      globalColumnPresets,
      upsertMutation,
      viewMode,
    ],
  );

  const createColumnPreset = useCallback(
    async (name: string, visible?: string[]) => {
      if (auth.role === "studio_anon") return "default";
      const id = `${name.toLowerCase().replace(/[^a-z0-9_-]/g, "-")}-${Date.now().toString(36)}`;
      const newPreset: GlobalColumnPreset = {
        id,
        name,
        visibleColumns: visible ?? [...activeColumnPreset.visibleColumns],
      };
      const nextPresets = [...globalColumnPresets, newPreset];
      await upsertMutation.mutateAsync({
        key: buildGlobalColumnPresetsScopeKey(viewMode),
        config: { presets: nextPresets } as unknown as SavedViewConfig,
      });
      setColumnPresetId(id);
      return id;
    },
    [
      activeColumnPreset.visibleColumns,
      auth.role,
      globalColumnPresets,
      setColumnPresetId,
      upsertMutation,
      viewMode,
    ],
  );

  const selectColumnPreset = useCallback(
    (presetId: string) => {
      setColumnPresetId(presetId);
    },
    [setColumnPresetId],
  );

  // Lightroom View Options Sync
  const copyViewOptions = useCallback(() => {
    copyViewOptionsToClipboard(currentViewOptions);
  }, [currentViewOptions]);

  const pasteViewOptions = useCallback(
    (customOptions?: ViewOptions) => {
      const pasted = customOptions ?? readViewOptionsClipboard();
      if (!pasted) return false;
      applyConfig(
        {
          ...baseline,
          ...pasted,
          viewMode,
          subtasksDisplayMode,
          columnPresetId,
          showNotes: pasted.showDescriptions,
        },
        false,
      );
      return true;
    },
    [applyConfig, baseline, columnPresetId, subtasksDisplayMode, viewMode],
  );

  const pushViewOptionsToTargets = useCallback(
    async (targetScopeKeys: string[], syncColumnPreset = false) => {
      if (auth.role === "studio_anon") return;
      for (const tKey of targetScopeKeys) {
        const existingRec = viewConfigs.find((vc) => vc.scopeKey === tKey);
        const existingCfg = existingRec?.config ?? {};
        const nextCfg: SavedViewConfig = {
          ...existingCfg,
          groupBy: currentViewOptions.groupBy,
          visibility: currentViewOptions.visibility,
          showArchived: currentViewOptions.showArchived,
          showClosed: currentViewOptions.showClosed,
          showDescriptions: currentViewOptions.showDescriptions,
          showNotes: currentViewOptions.showDescriptions,
          showContextBadge: currentViewOptions.showContextBadge,
          showDependencyBadges: currentViewOptions.showDependencyBadges,
          showSubtaskBadge: currentViewOptions.showSubtaskBadge,
          dimUnavailable: currentViewOptions.dimUnavailable,
          ...(syncColumnPreset ? { columnPresetId } : {}),
        };
        await upsertMutation.mutateAsync({
          key: tKey,
          config: nextCfg,
        });
      }
    },
    [
      auth.role,
      columnPresetId,
      currentViewOptions,
      upsertMutation,
      viewConfigs,
    ],
  );

  const pullViewOptionsFromTarget = useCallback(
    async (sourceScopeKey: string, syncColumnPreset = false) => {
      const sourceRec =
        viewConfigs.find((vc) => vc.scopeKey === sourceScopeKey) ??
        viewConfigs.find(
          (vc) => vc.scopeKey === sourceScopeKey.replace(/:[^:]+$/, ""),
        );
      if (!sourceRec?.config) return;
      const normalized = normalizeViewSettings(sourceRec.config);
      applyConfig(
        {
          ...baseline,
          ...normalized,
          viewMode,
          subtasksDisplayMode,
          columnPresetId:
            syncColumnPreset && sourceRec.config.columnPresetId
              ? sourceRec.config.columnPresetId
              : columnPresetId,
          showNotes: normalized.showDescriptions,
        },
        false,
      );
    },
    [
      applyConfig,
      baseline,
      columnPresetId,
      subtasksDisplayMode,
      viewConfigs,
      viewMode,
    ],
  );

  return {
    scopeKey,
    isDirty,
    autosave,
    saveCurrentView,
    toggleAutosave,
    revertCurrentView,
    globalColumnPresets,
    activeColumnPreset,
    visibleColumns,
    toggleColumnOnActivePreset,
    createColumnPreset,
    selectColumnPreset,
    copyViewOptions,
    pasteViewOptions,
    pushViewOptionsToTargets,
    pullViewOptionsFromTarget,
    currentViewOptions,
    viewConfigs,
  };
}
