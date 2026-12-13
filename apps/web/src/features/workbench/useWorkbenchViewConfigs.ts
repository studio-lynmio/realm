import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RuleGroupType } from "react-querybuilder";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type { TaskVisibilityFilter } from "../../domain/taskAvailability";
import {
  legacyVisibilityToRuleGroup,
  normalizeRuleGroup,
} from "../../domain/taskFilterEngine";
import type { TaskGroupBy } from "../../domain/taskTree";
import type {
  ActionsColumnConfig,
  SavedViewConfig,
  SortDirection,
  StatusColumnConfig,
  TaskSortBy,
  ViewConfigRecord,
} from "../../domain/types";
import {
  type ActiveViewPresetId,
  type CustomViewPreset,
  doesViewOptionsMatchPreset,
  GLOBAL_VIEW_PRESETS_SCOPE_KEY,
  loadActivePresetId,
  resolveAllViewPresets,
  saveActivePresetId,
} from "../../domain/viewPresets";
import {
  areRuleGroupsEqual,
  buildGlobalColumnPresetsScopeKey,
  buildLegacyViewScopeKey,
  buildViewScopeKey,
  copyViewOptionsToClipboard,
  DEFAULT_ACTIONS_COLUMN_CONFIG,
  DEFAULT_STATUS_COLUMN_CONFIG,
  type GlobalColumnPreset,
  normalizeViewSettings,
  type OwnerDisplayMode,
  readViewOptionsClipboard,
  resolveGlobalColumnPresets,
  type SuspendedGroupMode,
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

  const filterRaw = (raw?.filter ??
    (raw?.visibility
      ? legacyVisibilityToRuleGroup(
          raw.visibility as TaskVisibilityFilter,
          raw.showClosed,
        )
      : defaults.filter)) as RuleGroupType;
  const filter = normalizeRuleGroup(filterRaw);

  const rawGroupBy = raw?.groupBy ?? defaults.groupBy;
  const groupBy = rawGroupBy === "stage" ? "lifecyclePhase" : rawGroupBy;

  return {
    viewMode: raw?.viewMode ?? defaults.viewMode,
    groupBy,
    visibility: raw?.visibility ?? defaults.visibility,
    filter,
    dimFinalized: raw?.dimFinalized ?? defaults.dimFinalized,
    suspendedGroupMode: raw?.suspendedGroupMode ?? defaults.suspendedGroupMode,
    ownerDisplayMode: raw?.ownerDisplayMode ?? defaults.ownerDisplayMode,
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
    pinCustom: raw?.pinCustom ?? defaults.pinCustom,
    sortBy: raw?.sortBy ?? defaults.sortBy,
    sortDir: raw?.sortDir ?? defaults.sortDir,
    monochromeBullets: raw?.monochromeBullets ?? defaults.monochromeBullets,
    actionsColumnConfig:
      raw?.actionsColumnConfig ?? defaults.actionsColumnConfig,
    statusColumnConfig: raw?.statusColumnConfig ?? defaults.statusColumnConfig,
  };
}

function areActionsConfigsEqual(
  a?: ActionsColumnConfig,
  b?: ActionsColumnConfig,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.includeHumanTaskOps === b.includeHumanTaskOps &&
    a.includeAssignmentOps === b.includeAssignmentOps &&
    a.includeSourceOps === b.includeSourceOps &&
    a.hideWhenColumnVisible === b.hideWhenColumnVisible &&
    a.ownerOpsScope === b.ownerOpsScope &&
    a.displayStyle === b.displayStyle
  );
}

function areStatusConfigsEqual(
  a?: StatusColumnConfig,
  b?: StatusColumnConfig,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.ownerOpsScope === b.ownerOpsScope;
}

function configsEqual(
  a: Required<SavedViewConfig>,
  b: Required<SavedViewConfig>,
): boolean {
  return (
    a.groupBy === b.groupBy &&
    areRuleGroupsEqual(a.filter, b.filter) &&
    a.dimFinalized === b.dimFinalized &&
    a.suspendedGroupMode === b.suspendedGroupMode &&
    a.ownerDisplayMode === b.ownerDisplayMode &&
    a.dimUnavailable === b.dimUnavailable &&
    a.showDescriptions === b.showDescriptions &&
    a.showContextBadge === b.showContextBadge &&
    a.showDependencyBadges === b.showDependencyBadges &&
    a.showSubtaskBadge === b.showSubtaskBadge &&
    a.columnPresetId === b.columnPresetId &&
    a.sortBy === b.sortBy &&
    a.sortDir === b.sortDir &&
    a.monochromeBullets === b.monochromeBullets &&
    areActionsConfigsEqual(a.actionsColumnConfig, b.actionsColumnConfig) &&
    areStatusConfigsEqual(a.statusColumnConfig, b.statusColumnConfig)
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
  filter: RuleGroupType;
  setFilter: (filter: RuleGroupType) => void;
  dimFinalized: boolean;
  setDimFinalized: (dim: boolean) => void;
  suspendedGroupMode: SuspendedGroupMode;
  setSuspendedGroupMode: (mode: SuspendedGroupMode) => void;
  ownerDisplayMode: OwnerDisplayMode;
  setOwnerDisplayMode: (mode: OwnerDisplayMode) => void;
  visibility?: TaskVisibilityFilter;
  setVisibility?: (visibility: TaskVisibilityFilter) => void;
  subtasksDisplayMode: SubtasksDisplayMode;
  setSubtasksDisplayMode: (mode: SubtasksDisplayMode) => void;
  showArchived?: boolean;
  setShowArchived?: (show: boolean) => void;
  showClosed?: boolean;
  setShowClosed?: (show: boolean) => void;
  dimUnavailable: boolean;
  setDimUnavailable: (dim: boolean) => void;
  showDescriptions: boolean;
  setShowDescriptions: (show: boolean) => void;
  showContextBadge: boolean;
  setShowContextBadge: (show: boolean) => void;
  showDependencyBadges: boolean;
  setShowDependencyBadges: (show: boolean) => void;
  showSubtaskBadge: boolean;
  setShowSubtaskBadge: (show: boolean) => void;
  columnPresetId: string;
  setColumnPresetId: (id: string) => void;
  sortBy: TaskSortBy;
  setSortBy: (sortBy: TaskSortBy) => void;
  sortDir: SortDirection;
  setSortDir: (sortDir: SortDirection) => void;
  monochromeBullets: boolean;
  setMonochromeBullets: (monochrome: boolean) => void;
  actionsColumnConfig?: ActionsColumnConfig;
  setActionsColumnConfig?: (cfg: ActionsColumnConfig) => void;
  statusColumnConfig?: StatusColumnConfig;
  setStatusColumnConfig?: (cfg: StatusColumnConfig) => void;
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
    filter,
    setFilter,
    dimFinalized,
    setDimFinalized,
    suspendedGroupMode,
    setSuspendedGroupMode,
    ownerDisplayMode,
    setOwnerDisplayMode,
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
    showDescriptions,
    setShowDescriptions,
    showContextBadge,
    setShowContextBadge,
    showDependencyBadges,
    setShowDependencyBadges,
    showSubtaskBadge,
    setShowSubtaskBadge,
    columnPresetId,
    setColumnPresetId,
    sortBy,
    setSortBy,
    sortDir,
    setSortDir,
    monochromeBullets,
    setMonochromeBullets,
    actionsColumnConfig,
    setActionsColumnConfig,
    statusColumnConfig,
    setStatusColumnConfig,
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
      filter: {
        combinator: "and",
        rules: [{ field: "availability", operator: "=", value: "remaining" }],
      },
      dimFinalized: true,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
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
      pinCustom: false,
      sortBy: "manual",
      sortDir: "desc",
      monochromeBullets: false,
      actionsColumnConfig: DEFAULT_ACTIONS_COLUMN_CONFIG,
      statusColumnConfig: DEFAULT_STATUS_COLUMN_CONFIG,
    }),
    [defaultViewMode],
  );

  const isCustomPinned = Boolean(savedRecord?.config?.pinCustom);

  const baseline = useMemo(
    () => normalizeConfig(savedRecord?.config, defaults),
    [savedRecord, defaults],
  );

  const currentConfig = useMemo<Required<SavedViewConfig>>(
    () => ({
      viewMode,
      groupBy,
      visibility: visibility ?? "remaining",
      filter,
      dimFinalized,
      suspendedGroupMode,
      ownerDisplayMode,
      subtasksDisplayMode,
      showArchived: showArchived ?? false,
      showClosed: showClosed ?? false,
      dimUnavailable,
      showNotes: showDescriptions,
      showDescriptions,
      showContextBadge,
      showDependencyBadges,
      showSubtaskBadge,
      columnPresetId,
      pinCustom: isCustomPinned,
      sortBy,
      sortDir,
      monochromeBullets,
      actionsColumnConfig: actionsColumnConfig ?? DEFAULT_ACTIONS_COLUMN_CONFIG,
      statusColumnConfig: statusColumnConfig ?? DEFAULT_STATUS_COLUMN_CONFIG,
    }),
    [
      viewMode,
      groupBy,
      visibility,
      filter,
      dimFinalized,
      suspendedGroupMode,
      ownerDisplayMode,
      subtasksDisplayMode,
      showArchived,
      showClosed,
      dimUnavailable,
      showDescriptions,
      showContextBadge,
      showDependencyBadges,
      showSubtaskBadge,
      columnPresetId,
      isCustomPinned,
      sortBy,
      sortDir,
      monochromeBullets,
      actionsColumnConfig,
      statusColumnConfig,
    ],
  );

  const currentViewOptions = useMemo<ViewOptions>(
    () => ({
      groupBy,
      filter,
      showDescriptions,
      showContextBadge,
      showDependencyBadges,
      showSubtaskBadge,
      dimUnavailable,
      dimFinalized,
      suspendedGroupMode,
      ownerDisplayMode,
      sortBy,
      sortDir,
      monochromeBullets,
      actionsColumnConfig: actionsColumnConfig ?? DEFAULT_ACTIONS_COLUMN_CONFIG,
      statusColumnConfig: statusColumnConfig ?? DEFAULT_STATUS_COLUMN_CONFIG,
    }),
    [
      groupBy,
      filter,
      showDescriptions,
      showContextBadge,
      showDependencyBadges,
      showSubtaskBadge,
      dimUnavailable,
      dimFinalized,
      suspendedGroupMode,
      ownerDisplayMode,
      sortBy,
      sortDir,
      monochromeBullets,
      actionsColumnConfig,
      statusColumnConfig,
    ],
  );

  const [activePresetId, setActivePresetIdState] =
    useState<ActiveViewPresetId>(loadActivePresetId);

  const allViewPresets = useMemo(
    () => resolveAllViewPresets(viewConfigs),
    [viewConfigs],
  );

  const activePreset = useMemo(
    () =>
      activePresetId === "custom"
        ? null
        : (allViewPresets.find((p) => p.id === activePresetId) ?? null),
    [allViewPresets, activePresetId],
  );

  const [customVisibleColumns, setCustomVisibleColumns] = useState<
    string[] | null
  >(null);

  const isPresetModified = useMemo(() => {
    if (activePresetId === "custom" || !activePreset) return false;
    if (customVisibleColumns !== null) return true;
    if (
      activePreset.columnPresetId &&
      columnPresetId !== activePreset.columnPresetId
    ) {
      return true;
    }
    return !doesViewOptionsMatchPreset(
      currentViewOptions,
      activePreset.options,
    );
  }, [
    activePresetId,
    activePreset,
    columnPresetId,
    currentViewOptions,
    customVisibleColumns,
  ]);

  const isDirty = useMemo(
    () => activePresetId === "custom" && !configsEqual(currentConfig, baseline),
    [activePresetId, currentConfig, baseline],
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
      if (cfg.filter) {
        setFilter(cfg.filter as RuleGroupType);
      }
      if (cfg.dimFinalized !== undefined) {
        setDimFinalized(cfg.dimFinalized);
      }
      if (cfg.suspendedGroupMode !== undefined) {
        setSuspendedGroupMode(cfg.suspendedGroupMode);
      }
      if (cfg.ownerDisplayMode !== undefined) {
        setOwnerDisplayMode(cfg.ownerDisplayMode);
      }
      if (setVisibility && !search?.has("visibility")) {
        setVisibility(cfg.visibility as TaskVisibilityFilter);
      }
      setSubtasksDisplayMode(cfg.subtasksDisplayMode as SubtasksDisplayMode);
      if (setShowArchived && !search?.has("showArchived")) {
        setShowArchived(cfg.showArchived);
      }
      if (setShowClosed && !search?.has("showClosed")) {
        setShowClosed(cfg.showClosed);
      }
      setDimUnavailable(cfg.dimUnavailable);
      setShowDescriptions(cfg.showDescriptions);
      setShowContextBadge(cfg.showContextBadge);
      setShowDependencyBadges(cfg.showDependencyBadges);
      setShowSubtaskBadge(cfg.showSubtaskBadge);
      setColumnPresetId(cfg.columnPresetId);
      if (cfg.sortBy) {
        setSortBy(cfg.sortBy);
      }
      if (cfg.sortDir) {
        setSortDir(cfg.sortDir);
      }
      if (cfg.monochromeBullets !== undefined) {
        setMonochromeBullets(cfg.monochromeBullets);
      }
      if (cfg.actionsColumnConfig && setActionsColumnConfig) {
        setActionsColumnConfig(cfg.actionsColumnConfig);
      }
      if (cfg.statusColumnConfig && setStatusColumnConfig) {
        setStatusColumnConfig(cfg.statusColumnConfig);
      }
    },
    [
      setActionsColumnConfig,
      setColumnPresetId,
      setDimFinalized,
      setDimUnavailable,
      setFilter,
      setGroupBy,
      setMonochromeBullets,
      setOwnerDisplayMode,
      setShowArchived,
      setShowClosed,
      setShowContextBadge,
      setShowDependencyBadges,
      setShowDescriptions,
      setShowSubtaskBadge,
      setSortBy,
      setSortDir,
      setStatusColumnConfig,
      setSubtasksDisplayMode,
      setSuspendedGroupMode,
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

    const isContextPinned = Boolean(savedRecord?.config?.pinCustom);
    if (isContextPinned) {
      setActivePresetIdState("custom");
      if (savedRecord) {
        applyConfig(normalizeConfig(savedRecord.config, defaults), isInitial);
      } else {
        applyConfig(defaults, false);
      }
    } else {
      const globalPresetId = loadActivePresetId();
      setActivePresetIdState(globalPresetId);
      const targetPreset =
        globalPresetId === "custom"
          ? null
          : (allViewPresets.find((p) => p.id === globalPresetId) ?? null);

      if (globalPresetId !== "custom" && targetPreset) {
        const base = savedRecord
          ? normalizeConfig(savedRecord.config, defaults)
          : defaults;
        const nextColumnPresetId =
          targetPreset.columnPresetId ?? columnPresetId;
        applyConfig(
          {
            ...base,
            ...targetPreset.options,
            viewMode,
            subtasksDisplayMode,
            columnPresetId: nextColumnPresetId,
            showDescriptions: targetPreset.options.showDescriptions,
          },
          false,
        );
        if (targetPreset.columnPresetId) {
          setCustomVisibleColumns(null);
        }
      } else if (savedRecord) {
        applyConfig(normalizeConfig(savedRecord.config, defaults), isInitial);
      } else if (!isInitial) {
        applyConfig(defaults, false);
      }
    }
  }, [
    allViewPresets,
    applyConfig,
    columnPresetId,
    defaults,
    isFetched,
    savedRecord,
    scopeKey,
    subtasksDisplayMode,
    viewMode,
  ]);

  const debounceRef = useRef<number | null>(null);
  useEffect(() => {
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }
    if (
      !autosave ||
      !isDirty ||
      auth.role === "studio_anon" ||
      activePresetId !== "custom"
    ) {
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
  }, [
    activePresetId,
    auth.role,
    autosave,
    currentConfig,
    isDirty,
    scopeKey,
    upsertMutation,
  ]);

  const togglePinCustom = useCallback(() => {
    if (auth.role === "studio_anon") return;
    const nextPinned = !isCustomPinned;
    if (nextPinned && activePresetId !== "custom") {
      setActivePresetIdState("custom");
    }
    upsertMutation.mutate({
      key: scopeKey,
      config: {
        ...currentConfig,
        pinCustom: nextPinned,
      },
    });
  }, [
    activePresetId,
    auth.role,
    currentConfig,
    isCustomPinned,
    scopeKey,
    upsertMutation,
  ]);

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
    setCustomVisibleColumns(null);
  }, [applyConfig, baseline]);

  // Cognitive View Presets Handlers
  const selectPreset = useCallback(
    (presetId: ActiveViewPresetId) => {
      setActivePresetIdState(presetId);
      saveActivePresetId(presetId);
      if (presetId === "custom") {
        applyConfig(baseline, false);
      } else {
        const target = allViewPresets.find((p) => p.id === presetId);
        if (target) {
          const nextColumnPresetId = target.columnPresetId ?? columnPresetId;
          applyConfig(
            {
              ...baseline,
              ...target.options,
              viewMode,
              subtasksDisplayMode,
              columnPresetId: nextColumnPresetId,
              showDescriptions: target.options.showDescriptions,
            },
            false,
          );
          if (target.columnPresetId) {
            setCustomVisibleColumns(null);
          }
        }
      }
    },
    [
      allViewPresets,
      applyConfig,
      baseline,
      columnPresetId,
      subtasksDisplayMode,
      viewMode,
    ],
  );

  const [columnSizingRevision, setColumnSizingRevision] = useState(0);

  const resetToActivePreset = useCallback(() => {
    setColumnSizingRevision((rev) => rev + 1);
    if (activePresetId === "custom" || !activePreset) {
      applyConfig(baseline, false);
      setCustomVisibleColumns(null);
    } else {
      const nextColumnPresetId = activePreset.columnPresetId ?? "default";
      applyConfig(
        {
          ...baseline,
          ...activePreset.options,
          viewMode,
          subtasksDisplayMode,
          columnPresetId: nextColumnPresetId,
          showDescriptions: activePreset.options.showDescriptions,
        },
        false,
      );
      setCustomVisibleColumns(null);
    }
  }, [
    activePreset,
    activePresetId,
    applyConfig,
    baseline,
    subtasksDisplayMode,
    viewMode,
  ]);

  const saveCurrentToContextCustom = useCallback(() => {
    setActivePresetIdState("custom");
    saveActivePresetId("custom");
    if (auth.role === "studio_anon") return;
    upsertMutation.mutate({
      key: scopeKey,
      config: currentConfig,
    });
  }, [auth.role, currentConfig, scopeKey, upsertMutation]);

  const saveCurrentAsNewPreset = useCallback(
    async (name: string) => {
      if (auth.role === "studio_anon") return "custom";
      const id = `preset-${name.toLowerCase().replace(/[^a-z0-9_-]/g, "-")}-${Date.now().toString(36)}`;
      const existingGlobalRecord = viewConfigs.find(
        (vc) => vc.scopeKey === GLOBAL_VIEW_PRESETS_SCOPE_KEY,
      );
      const existingPresets: CustomViewPreset[] = [];
      if (
        existingGlobalRecord &&
        typeof existingGlobalRecord.config === "object" &&
        existingGlobalRecord.config !== null
      ) {
        const candidate = existingGlobalRecord.config as { presets?: unknown };
        if (Array.isArray(candidate.presets)) {
          for (const p of candidate.presets) {
            if (
              p &&
              typeof p === "object" &&
              typeof (p as { id?: unknown }).id === "string" &&
              typeof (p as { name?: unknown }).name === "string" &&
              (p as { options?: unknown }).options
            ) {
              existingPresets.push(p as CustomViewPreset);
            }
          }
        }
      }
      const nextCustomPresets: CustomViewPreset[] = [
        ...existingPresets,
        {
          id,
          name,
          options: { ...currentViewOptions },
          ...(columnPresetId ? { columnPresetId } : {}),
        },
      ];
      await upsertMutation.mutateAsync({
        key: GLOBAL_VIEW_PRESETS_SCOPE_KEY,
        config: { presets: nextCustomPresets } as unknown as SavedViewConfig,
      });
      setActivePresetIdState(id);
      saveActivePresetId(id);
      return id;
    },
    [
      auth.role,
      columnPresetId,
      currentViewOptions,
      upsertMutation,
      viewConfigs,
    ],
  );

  const deleteCustomPreset = useCallback(
    async (presetId: string) => {
      if (auth.role === "studio_anon") return;
      const existingGlobalRecord = viewConfigs.find(
        (vc) => vc.scopeKey === GLOBAL_VIEW_PRESETS_SCOPE_KEY,
      );
      if (!existingGlobalRecord) return;
      const existingPresets: CustomViewPreset[] = [];
      if (
        typeof existingGlobalRecord.config === "object" &&
        existingGlobalRecord.config !== null
      ) {
        const candidate = existingGlobalRecord.config as { presets?: unknown };
        if (Array.isArray(candidate.presets)) {
          for (const p of candidate.presets) {
            if (
              p &&
              typeof p === "object" &&
              typeof (p as { id?: unknown }).id === "string" &&
              typeof (p as { name?: unknown }).name === "string" &&
              (p as { options?: unknown }).options
            ) {
              if ((p as { id: string }).id !== presetId) {
                existingPresets.push(p as CustomViewPreset);
              }
            }
          }
        }
      }
      await upsertMutation.mutateAsync({
        key: GLOBAL_VIEW_PRESETS_SCOPE_KEY,
        config: { presets: existingPresets } as unknown as SavedViewConfig,
      });
      if (activePresetId === presetId) {
        selectPreset("custom");
      }
    },
    [activePresetId, auth.role, selectPreset, upsertMutation, viewConfigs],
  );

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
        visibleColumns: ["owner", "status", "priority", "dates", "actions"],
      }
    );
  }, [globalColumnPresets, columnPresetId]);

  const visibleColumns = useMemo(
    () => customVisibleColumns ?? activeColumnPreset.visibleColumns,
    [customVisibleColumns, activeColumnPreset.visibleColumns],
  );

  const toggleColumnOnActivePreset = useCallback(
    (columnId: string) => {
      const base = customVisibleColumns ?? activeColumnPreset.visibleColumns;
      const exists = base.includes(columnId);
      const nextVisible = exists
        ? base.filter((c) => c !== columnId)
        : [...base, columnId];
      setCustomVisibleColumns(nextVisible);
    },
    [customVisibleColumns, activeColumnPreset.visibleColumns],
  );

  const updateColumnPreset = useCallback(
    async (presetId: string) => {
      if (auth.role === "studio_anon") return;
      const targetColumns =
        customVisibleColumns ?? activeColumnPreset.visibleColumns;
      const nextPresets = globalColumnPresets.map((preset) => {
        if (preset.id !== presetId) return preset;
        return { ...preset, visibleColumns: targetColumns };
      });
      await upsertMutation.mutateAsync({
        key: buildGlobalColumnPresetsScopeKey(viewMode),
        config: { presets: nextPresets } as unknown as SavedViewConfig,
      });
      setCustomVisibleColumns(null);
    },
    [
      activeColumnPreset.visibleColumns,
      auth.role,
      customVisibleColumns,
      globalColumnPresets,
      upsertMutation,
      viewMode,
    ],
  );

  const resetColumnPreset = useCallback((_presetId?: string) => {
    setCustomVisibleColumns(null);
  }, []);

  const deleteColumnPreset = useCallback(
    async (presetId: string) => {
      if (auth.role === "studio_anon") return;
      const nextPresets = globalColumnPresets.filter((p) => p.id !== presetId);
      await upsertMutation.mutateAsync({
        key: buildGlobalColumnPresetsScopeKey(viewMode),
        config: { presets: nextPresets } as unknown as SavedViewConfig,
      });
      if (columnPresetId === presetId) {
        setColumnPresetId(nextPresets[0]?.id ?? "default");
      }
      setCustomVisibleColumns(null);
    },
    [
      auth.role,
      columnPresetId,
      globalColumnPresets,
      setColumnPresetId,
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
        visibleColumns: visible ?? [...visibleColumns],
      };
      const nextPresets = [...globalColumnPresets, newPreset];
      await upsertMutation.mutateAsync({
        key: buildGlobalColumnPresetsScopeKey(viewMode),
        config: { presets: nextPresets } as unknown as SavedViewConfig,
      });
      setColumnPresetId(id);
      setCustomVisibleColumns(null);
      return id;
    },
    [
      auth.role,
      globalColumnPresets,
      setColumnPresetId,
      upsertMutation,
      viewMode,
      visibleColumns,
    ],
  );

  const selectColumnPreset = useCallback(
    (presetId: string) => {
      setColumnPresetId(presetId);
      setCustomVisibleColumns(null);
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
          showDescriptions: pasted.showDescriptions,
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
          filter: currentViewOptions.filter,
          dimFinalized: currentViewOptions.dimFinalized,
          suspendedGroupMode: currentViewOptions.suspendedGroupMode,
          ownerDisplayMode: currentViewOptions.ownerDisplayMode,
          showDescriptions: currentViewOptions.showDescriptions,
          showContextBadge: currentViewOptions.showContextBadge,
          showDependencyBadges: currentViewOptions.showDependencyBadges,
          showSubtaskBadge: currentViewOptions.showSubtaskBadge,
          dimUnavailable: currentViewOptions.dimUnavailable,
          sortBy: currentViewOptions.sortBy,
          sortDir: currentViewOptions.sortDir,
          monochromeBullets: currentViewOptions.monochromeBullets,
          ...(currentViewOptions.actionsColumnConfig
            ? { actionsColumnConfig: currentViewOptions.actionsColumnConfig }
            : {}),
          ...(currentViewOptions.statusColumnConfig
            ? { statusColumnConfig: currentViewOptions.statusColumnConfig }
            : {}),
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
          showDescriptions: normalized.showDescriptions,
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
    updateColumnPreset,
    resetColumnPreset,
    deleteColumnPreset,
    copyViewOptions,
    pasteViewOptions,
    pushViewOptionsToTargets,
    pullViewOptionsFromTarget,
    currentViewOptions,
    viewConfigs,
    isCustomPinned,
    togglePinCustom,
    activePresetId,
    activePreset,
    allViewPresets,
    isPresetModified,
    selectPreset,
    resetToActivePreset,
    saveCurrentToContextCustom,
    saveCurrentAsNewPreset,
    deleteCustomPreset,
    columnSizingRevision,
  };
}
