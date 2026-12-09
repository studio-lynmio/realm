import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App as AntdApp } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { RuleGroupType } from "react-querybuilder";
import type { AuthSessionContext, RealmDataClient } from "../domain/client";
import { getDescendantContextIds } from "../domain/docTree";
import {
  type ExternalLinkRule,
  loadExternalLinkRules,
  saveExternalLinkRules,
} from "../domain/externalLinks";
import type { TaskVisibilityFilter } from "../domain/taskAvailability";
import { QUICK_TASK_FIELD_REGISTRY } from "../domain/taskFieldConfig";
import { TASK_FILTER_FIELDS } from "../domain/taskFilterFields";
import {
  countNonFinalDescendants,
  getContextBreadcrumbs,
  getEntityContextIds,
  type TaskGroupBy,
  type TaskTreeNode,
} from "../domain/taskTree";
import {
  type ContextType,
  type LensDefinition,
  type RoleTier,
  type SortDirection,
  TASK_TYPES,
  type Task,
  type TaskPriority,
  type TaskSortBy,
} from "../domain/types";
import {
  ACCENT_COLOR_PRESETS,
  loadAccentColor,
  loadShowTaskOperationTooltips,
  saveAccentColor,
  saveShowTaskOperationTooltips,
} from "../domain/userPreferences";
import {
  buildViewScopeKey,
  type OwnerDisplayMode,
  readViewOptionsClipboard,
  type SuspendedGroupMode,
} from "../domain/viewSettings";
import {
  buildWorkDomainFromLens,
  findPerspective,
  getWorkDomain,
  WORK_DOMAINS,
} from "../domain/workbenchLenses";
import {
  CreateEntityModal,
  type ParentTaskRef,
} from "../features/CreateEntityModal";
import { EntityDetailView } from "../features/EntityDetailView";
import { TrashView } from "../features/trash/TrashView";
import { UndoProvider, useUndo } from "../features/undo";
import { useOutlinerCollapseState } from "../features/workbench/useOutlinerCollapseState";
import { useWorkbenchActions } from "../features/workbench/useWorkbenchActions";
import { useWorkbenchCalendar } from "../features/workbench/useWorkbenchCalendar";
import { useWorkbenchData } from "../features/workbench/useWorkbenchData";
import { useWorkbenchMutations } from "../features/workbench/useWorkbenchMutations";
import { useWorkbenchUrlState } from "../features/workbench/useWorkbenchUrlState";
import { useWorkbenchViewConfigs } from "../features/workbench/useWorkbenchViewConfigs";
import {
  type ContextSyncCandidate,
  PasteViewOptionsModal,
  PullViewOptionsModal,
  PushViewOptionsModal,
} from "../features/workbench/ViewSettingsSyncModal";
import { WorkbenchBreadcrumb } from "../features/workbench/WorkbenchBreadcrumb";
import { WorkbenchBulkBar } from "../features/workbench/WorkbenchBulkBar";
import { WorkbenchContent } from "../features/workbench/WorkbenchContent";
import { ActionToastHost } from "../ui/ActionToastHost";
import {
  AppSidebar,
  type SidebarDomainId,
  type SidebarRoleOption,
  type SidebarTreeSection,
} from "../ui/AppSidebar";
import {
  CommandPalette,
  type CommandPaletteQuickAction,
} from "../ui/CommandPalette";
import {
  IconAdd,
  IconArchive,
  IconPopOut,
  IconRename,
  IconTrash,
} from "../ui/icons";
import { ViewTopBar } from "../ui/ViewTopBar";

const ROLE_OPTIONS: readonly SidebarRoleOption[] = [
  { value: "studio_admin", shortLabel: "Admin", initial: "A" },
  { value: "studio_director", shortLabel: "Director", initial: "D" },
  { value: "studio_artist", shortLabel: "Artist", initial: "S" },
  { value: "studio_anon", shortLabel: "Anon", initial: "?" },
];

const GROUP_BY_OPTIONS: Array<{ label: string; value: TaskGroupBy }> = [
  { label: "Status", value: "status" },
  { label: "State Group", value: "stage" },
  { label: "Priority", value: "priority" },
  { label: "Context", value: "context" },
  { label: "None", value: "none" },
];

function collectDescendantIds(
  nodes: readonly TaskTreeNode[],
  targetId: string,
): string[] {
  const result: string[] = [];
  function search(node: TaskTreeNode): boolean {
    if (node.task.id === targetId) {
      function gather(subNode: TaskTreeNode) {
        result.push(subNode.task.id);
        if (subNode.subRows) {
          for (const child of subNode.subRows) {
            gather(child);
          }
        }
      }
      if (node.subRows) {
        for (const child of node.subRows) {
          gather(child);
        }
      }
      return true;
    }
    if (node.subRows) {
      for (const child of node.subRows) {
        if (search(child)) {
          return true;
        }
      }
    }
    return false;
  }
  for (const groupNode of nodes) {
    if (search(groupNode)) {
      break;
    }
  }
  return result;
}

export interface WorkbenchPageProps {
  client: RealmDataClient;
  auth: AuthSessionContext;
  onChangeRole?: ((role: RoleTier) => void) | undefined;
  userLabel?: string | undefined;
  onSignOut?: (() => void) | undefined;
  collabWsUrl?: string | null | undefined;
}

function WorkbenchPageInner({
  client,
  auth,
  onChangeRole,
  userLabel,
  onSignOut,
  collabWsUrl,
}: WorkbenchPageProps) {
  const { toasts, dismissToast } = useUndo();
  const {
    activeDomain,
    activePerspectiveId,
    selectedContextId,
    setSelectedContextId,
    selectDomain,
    selectPerspective,
    selectContext,
    openContextsOutliner,
    activeKind,
    setActiveKind,
    viewMode,
    setViewMode,
    focusedTaskId,
    setFocusedTaskId,
    groupBy,
    setGroupBy,
    visibility,
    setVisibility,
    showClosed,
    setShowClosed,
    showArchived,
    setShowArchived,
    dimUnavailable,
    setDimUnavailable,
    toggleDimUnavailable,
    showNotes,
    setShowNotes,
    toggleShowNotes,
    subtasksDisplayMode,
    setSubtasksDisplayMode,
    composerFields,
    updateComposerFields,
    selectedEntityId,
    setSelectedEntityId,
    selectedDocId,
    setSelectedDocId,
    detailMode,
    setDetailMode,
  } = useWorkbenchUrlState();

  const { modal, message } = AntdApp.useApp();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [renamingContextId, setRenamingContextId] = useState<string | null>(
    null,
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [createKindOverride, setCreateKindOverride] = useState<
    "task" | "asset" | "context" | null
  >(null);
  const [createParentContextId, setCreateParentContextId] = useState<
    string | null
  >(null);
  const [createParentTask, setCreateParentTask] =
    useState<ParentTaskRef | null>(null);
  const [boardRevision, setBoardRevision] = useState(0);
  const [externalLinkRules, setExternalLinkRules] = useState<
    ExternalLinkRule[]
  >(() => loadExternalLinkRules());
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(
    () => new Set(),
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset selection when switching viewMode or activeKind
  useEffect(() => {
    setSelectedTaskIds(new Set());
  }, [viewMode, activeKind]);

  const [showContextBadge, setShowContextBadge] = useState<boolean>(true);
  const [showDependencyBadges, setShowDependencyBadges] =
    useState<boolean>(true);
  const [showSubtaskBadge, setShowSubtaskBadge] = useState<boolean>(true);
  const [columnPresetId, setColumnPresetId] = useState<string>("default");
  const [sortBy, setSortBy] = useState<TaskSortBy>("manual");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [monochromeBullets, setMonochromeBullets] = useState<boolean>(false);
  const [statusGroupOrder, setStatusGroupOrder] =
    useState<SortDirection>("desc");

  const [filter, setFilter] = useState<RuleGroupType>(() => ({
    combinator: "and",
    rules: [{ field: "availability", operator: "=", value: "remaining" }],
  }));
  const [dimFinalized, setDimFinalized] = useState<boolean>(true);
  const [suspendedGroupMode, setSuspendedGroupMode] =
    useState<SuspendedGroupMode>("combined");
  const [ownerDisplayMode, setOwnerDisplayMode] =
    useState<OwnerDisplayMode>("avatar_only");
  const [globalFilter, setGlobalFilter] = useState<string>("");

  const [activeAccentColor, setActiveAccentColor] = useState(() =>
    loadAccentColor(),
  );

  const handleSelectAccent = useCallback((presetId: string) => {
    const target = ACCENT_COLOR_PRESETS.find((p) => p.id === presetId);
    if (!target) return;
    setActiveAccentColor(target);
    saveAccentColor(target);
  }, []);

  const [showTaskOperationTooltips, setShowTaskOperationTooltips] = useState(
    () => loadShowTaskOperationTooltips(auth.role),
  );

  const handleToggleShowTaskOperationTooltips = useCallback((show: boolean) => {
    setShowTaskOperationTooltips(show);
    saveShowTaskOperationTooltips(show);
  }, []);

  useEffect(() => {
    setShowTaskOperationTooltips(loadShowTaskOperationTooltips(auth.role));
  }, [auth.role]);

  const handleToggleStatusGroupOrder = useCallback(() => {
    setStatusGroupOrder((prev) => (prev === "asc" ? "desc" : "asc"));
  }, []);

  const handleToggleSortDir = useCallback(() => {
    setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
  }, []);

  const handleToggleMonochromeBullets = useCallback(() => {
    setMonochromeBullets((prev) => !prev);
  }, []);

  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pushModalOpen, setPushModalOpen] = useState(false);
  const [pullModalOpen, setPullModalOpen] = useState(false);
  const [clipboardRevision, setClipboardRevision] = useState(0);

  const [trashOpen, setTrashOpen] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("trash") === "1";
  });

  const handleSetTrashOpen = useCallback((open: boolean) => {
    setTrashOpen(open);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (open) {
        url.searchParams.set("trash", "1");
      } else {
        url.searchParams.delete("trash");
      }
      window.history.replaceState(
        null,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    }
  }, []);

  const handleSelectDomain = useCallback(
    (domainId: SidebarDomainId) => {
      setErrorMsg(null);
      handleSetTrashOpen(false);
      selectDomain(domainId);
    },
    [handleSetTrashOpen, selectDomain],
  );

  const handleSelectPerspective = useCallback(
    (perspectiveId: string) => {
      setErrorMsg(null);
      handleSetTrashOpen(false);
      selectPerspective(perspectiveId);
    },
    [handleSetTrashOpen, selectPerspective],
  );

  const handleSelectContext = useCallback(
    (contextId: string | null) => {
      handleSetTrashOpen(false);
      selectContext(contextId);
    },
    [handleSetTrashOpen, selectContext],
  );

  const handleOpenContextsOutliner = useCallback(() => {
    handleSetTrashOpen(false);
    openContextsOutliner();
  }, [handleSetTrashOpen, openContextsOutliner]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && trashOpen) {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable ||
            target.closest(".ant-modal-wrap, .ant-modal, .ant-dropdown"))
        ) {
          return;
        }
        handleSetTrashOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [trashOpen, handleSetTrashOpen]);

  useEffect(() => {
    const handlePopState = () => {
      const isTrash =
        new URLSearchParams(window.location.search).get("trash") === "1";
      setTrashOpen(isTrash);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleToggleSelectTask = useCallback((task: Task) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(task.id)) {
        next.delete(task.id);
      } else {
        next.add(task.id);
      }
      return next;
    });
  }, []);

  const queryClient = useQueryClient();

  const trashQuery = useQuery({
    queryKey: ["trash", auth.role, auth.sub],
    queryFn: () => client.listTrashEntities(null, 200, 0, auth),
    enabled: auth.role !== "studio_anon",
  });
  const trashItems = trashQuery.data ?? [];

  const { data: lensDefinitions = [] } = useQuery<LensDefinition[]>({
    queryKey: ["lens-definitions", auth.role],
    queryFn: () =>
      client.listLensDefinitions
        ? client.listLensDefinitions(auth)
        : Promise.resolve([]),
  });

  const extensibleLenses = useMemo(() => {
    return (lensDefinitions as LensDefinition[])
      .filter((l) => l.groupKind === "extensible" && l.isEnabled)
      .map(buildWorkDomainFromLens);
  }, [lensDefinitions]);

  const activeDomainSpec = getWorkDomain(activeDomain, extensibleLenses);
  const activePerspective = findPerspective(
    activeDomain,
    activePerspectiveId,
    extensibleLenses,
  );
  const isPlaceholderPerspective = activePerspective?.status === "placeholder";

  const {
    queryKey,
    relationshipsQueryKey,
    entities,
    isPending,
    isFetching,
    queryError,
    relationships,
    isFetchingRels,
    statusTransitions,
    entityById,
    contextById,
    selectedEntity,
    taskEntities,
    allTaskEntities,
    taskTreeGroups,
    taskBreadcrumbs,
    selectedContextBreadcrumb,
    selectedContextBreadcrumbs,
    contextTreeNodes,
    taskCountsByContextId,
    sidebarContextTree,
    participants,
    gridRows,
    kanbanColumns,
    kanbanCards,
  } = useWorkbenchData({
    client,
    auth,
    activeDomain,
    activeKind,
    activePerspective,
    selectedContextId,
    viewMode,
    focusedTaskId,
    groupBy,
    visibility,
    filter,
    suspendedGroupMode,
    showClosed,
    showArchived,
    selectedEntityId,
    sortBy,
    sortDir,
    statusGroupOrder,
  });

  // Resolve resilient effectiveAuth fallback:
  // If auth.actorId is null and role !== "studio_anon", fallback to matching loaded participant (sub/email match or roleTier match)
  const effectiveAuth = useMemo<AuthSessionContext>(() => {
    if (auth.actorId !== null || auth.role === "studio_anon") {
      return auth;
    }
    const matched =
      (auth.sub
        ? participants.find(
            (p) =>
              p.code?.toLowerCase() === auth.sub?.toLowerCase() ||
              p.email?.toLowerCase().startsWith(auth.sub?.toLowerCase() ?? ""),
          )
        : undefined) ??
      participants.find((p) => p.roleTier === auth.role) ??
      participants[0];

    if (matched?.id) {
      return {
        ...auth,
        actorId: matched.id,
      };
    }
    return auth;
  }, [auth, participants]);

  const {
    workCalendarConfig,
    calendarRevision,
    calendarItems,
    handleSelectCalendarItem,
    handleRescheduleCalendarItem,
    handleAddOverride,
    handleRemoveOverride,
  } = useWorkbenchCalendar({
    activeKind,
    viewMode,
    taskEntities,
    statusTransitions,
    entityById,
    client,
    auth: effectiveAuth,
    setSelectedEntityId,
    setErrorMsg,
  });

  const bumpBoardRevision = useCallback(() => {
    setBoardRevision((r) => r + 1);
  }, []);

  const {
    updateEntityMutation,
    transitionMutation,
    archiveMutation,
    deleteEntityMutation,
    handleCellUpdate,
    handleMoveCard,
    handleDrawerUpdated,
    handleMoveTask,
    handleMoveContext,
    handleToggleArchive,
    handleDeleteEntity,
    handleExecuteTaskOperation: rawExecuteTaskOperation,
  } = useWorkbenchMutations({
    client,
    auth: effectiveAuth,
    queryKey,
    relationshipsQueryKey,
    relationships,
    entityById,
    selectedEntityId,
    setSelectedEntityId,
    setErrorMsg,
    onBoardChanged: bumpBoardRevision,
  });

  const handleExecuteTaskOperation = useCallback(
    (
      taskId: string,
      payload: Parameters<typeof rawExecuteTaskOperation>[1],
    ) => {
      const isCompleteOp =
        payload.operation === "complete" ||
        payload.operation === "complete_and_request_review" ||
        payload.operation === "complete_review";

      if (isCompleteOp) {
        const nonFinalCount = countNonFinalDescendants(
          taskId,
          allTaskEntities,
          relationships,
        );
        if (nonFinalCount > 0) {
          modal.confirm({
            title: "Cascading Subtask Completion",
            content: `This task has ${nonFinalCount} unfinished subtask(s). Completing it will mark all ${nonFinalCount} subtask(s) as Exited per WS-HumanTask 1.1 §4.10.4. Do you want to proceed?`,
            okText: "Proceed",
            cancelText: "Cancel",
            onOk: () => {
              rawExecuteTaskOperation(taskId, payload);
            },
          });
          return;
        }
      }

      rawExecuteTaskOperation(taskId, payload);
    },
    [rawExecuteTaskOperation, allTaskEntities, relationships, modal],
  );

  const {
    handleQuickCreateSubtask,
    handleQuickCreateTaskInGroup,
    handleFocusTask,
    handleCopyEntityLink,
    handleCopyMarkdownLink,
    handleCopyEntityCode,
    handleOpenInNewTab,
    handleOpenInDrawer,
    handleConvertTaskToContext,
  } = useWorkbenchActions({
    client,
    auth: effectiveAuth,
    groupBy,
    selectedContextId,
    relationships,
    entityById,
    selectContext,
    setSelectedEntityId,
    setDetailMode,
    setActiveKind,
    setViewMode,
    setFocusedTaskId,
    setErrorMsg,
  });

  const {
    isDirty: isViewDirty,
    autosave: autosaveView,
    saveCurrentView,
    toggleAutosave: toggleAutosaveView,
    revertCurrentView,
    globalColumnPresets,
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
    allViewPresets,
    isPresetModified,
    selectPreset,
    resetToActivePreset,
    saveCurrentToContextCustom,
    saveCurrentAsNewPreset,
    deleteCustomPreset,
  } = useWorkbenchViewConfigs({
    client,
    auth: effectiveAuth,
    activeDomain,
    activePerspectiveId,
    selectedContextId,
    activeKind,
    viewMode,
    setViewMode,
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
    sortBy,
    setSortBy,
    sortDir,
    setSortDir,
    monochromeBullets,
    setMonochromeBullets,
  });

  const {
    collapsedTaskIds,
    toggleCollapseTask,
    expandSubtasks,
    collapseSubtasks,
    expandAll,
    collapseAll,
  } = useOutlinerCollapseState({
    auth: effectiveAuth,
    activeDomain,
    activePerspectiveId,
    selectedContextId,
  });

  const allParentTaskIds = useMemo(() => {
    const ids: string[] = [];
    function walk(node: TaskTreeNode) {
      if (node.subRows && node.subRows.length > 0) {
        ids.push(node.task.id);
        for (const child of node.subRows) {
          walk(child);
        }
      }
    }
    for (const grp of taskTreeGroups) {
      for (const node of grp.nodes) {
        walk(node);
      }
    }
    return ids;
  }, [taskTreeGroups]);

  const handleToggleCollapseTask = useCallback(
    (taskId: string, recursive = false) => {
      if (recursive) {
        const allGroupNodes = taskTreeGroups.flatMap((g) => g.nodes);
        const descendantIds = collectDescendantIds(allGroupNodes, taskId);
        toggleCollapseTask(taskId, true, descendantIds);
      } else {
        toggleCollapseTask(taskId, false);
      }
    },
    [taskTreeGroups, toggleCollapseTask],
  );

  const handleExpandSubtasks = useCallback(
    (taskId: string) => {
      const allGroupNodes = taskTreeGroups.flatMap((g) => g.nodes);
      const descendantIds = collectDescendantIds(allGroupNodes, taskId);
      expandSubtasks(taskId, descendantIds);
    },
    [taskTreeGroups, expandSubtasks],
  );

  const handleCollapseSubtasks = useCallback(
    (taskId: string) => {
      const allGroupNodes = taskTreeGroups.flatMap((g) => g.nodes);
      const descendantIds = collectDescendantIds(allGroupNodes, taskId);
      collapseSubtasks(taskId, descendantIds);
    },
    [taskTreeGroups, collapseSubtasks],
  );

  const ancestorCandidates = useMemo<ContextSyncCandidate[]>(() => {
    if (!selectedContextId) return [];
    return selectedContextBreadcrumbs
      .filter((c) => c.id !== selectedContextId)
      .map((c) => ({
        id: c.id,
        name: c.name,
        type: c.contextType ?? "context",
        scopeKey: buildViewScopeKey(
          activeDomain,
          activePerspectiveId,
          c.id,
          viewMode,
        ),
      }))
      .reverse();
  }, [
    selectedContextId,
    selectedContextBreadcrumbs,
    activeDomain,
    activePerspectiveId,
    viewMode,
  ]);

  const childCandidates = useMemo<ContextSyncCandidate[]>(() => {
    const allContexts = Array.from(contextById.values());
    if (!selectedContextId) {
      return allContexts
        .filter((ctx) => !ctx.parentContextId && !ctx.deletedAt)
        .map((ctx) => ({
          id: ctx.id,
          name: ctx.name,
          type: ctx.contextType ?? "context",
          scopeKey: buildViewScopeKey(
            activeDomain,
            activePerspectiveId,
            ctx.id,
            viewMode,
          ),
        }));
    }
    const descendantIds = getDescendantContextIds(
      selectedContextId,
      allContexts,
      relationships,
    );
    const candidates: ContextSyncCandidate[] = [];
    for (const cid of descendantIds) {
      const ctx = contextById.get(cid);
      if (ctx && ctx.id !== selectedContextId && !ctx.deletedAt) {
        candidates.push({
          id: ctx.id,
          name: ctx.name,
          type: ctx.contextType ?? "context",
          scopeKey: buildViewScopeKey(
            activeDomain,
            activePerspectiveId,
            ctx.id,
            viewMode,
          ),
        });
      }
    }
    return candidates;
  }, [
    selectedContextId,
    contextById,
    relationships,
    activeDomain,
    activePerspectiveId,
    viewMode,
  ]);

  const handleCreateColumnPreset = useCallback(() => {
    let presetName = "";
    modal.confirm({
      title: "Create Column Preset",
      content: (
        <div style={{ marginTop: 12 }}>
          <input
            type="text"
            placeholder="e.g. Minimal, Planning, Review"
            className="ant-input"
            onChange={(e) => {
              presetName = e.target.value;
            }}
          />
        </div>
      ),
      onOk: async () => {
        const trimmed = presetName.trim();
        if (!trimmed) {
          message.warning("Preset name cannot be empty");
          return;
        }
        try {
          await createColumnPreset(trimmed, visibleColumns);
          message.success(`Preset "${trimmed}" created`);
        } catch {
          message.error("Failed to create column preset");
        }
      },
    });
  }, [modal, createColumnPreset, visibleColumns, message]);

  const handleSaveCurrentAsNewPreset = useCallback(() => {
    let presetName = "";
    modal.confirm({
      title: "Save Current as View Preset",
      content: (
        <div style={{ marginTop: 12 }}>
          <input
            type="text"
            placeholder="e.g. My Custom Sprint View"
            className="ant-input"
            onChange={(e) => {
              presetName = e.target.value;
            }}
          />
        </div>
      ),
      onOk: async () => {
        const trimmed = presetName.trim();
        if (!trimmed) {
          message.warning("Preset name cannot be empty");
          return;
        }
        try {
          await saveCurrentAsNewPreset(trimmed);
          message.success(`View preset "${trimmed}" saved`);
        } catch {
          message.error("Failed to save view preset");
        }
      },
    });
  }, [message, modal, saveCurrentAsNewPreset]);

  const handleCopyViewOptions = useCallback(() => {
    copyViewOptions();
    setClipboardRevision((r) => r + 1);
    message.success("View options copied to clipboard");
  }, [copyViewOptions, message]);

  const hasClipboardViewOptions = useMemo(() => {
    void clipboardRevision;
    return Boolean(readViewOptionsClipboard());
  }, [clipboardRevision]);

  const viewOptions =
    activeKind === "task"
      ? [
          { label: "Outliner", value: "outliner" as const },
          { label: "Grid", value: "grid" as const },
          { label: "Kanban", value: "kanban" as const },
          { label: "Calendar", value: "calendar" as const },
          { label: "Pages", value: "pages" as const },
        ]
      : activeKind === "context"
        ? [
            { label: "Outliner", value: "outliner" as const },
            { label: "Grid", value: "grid" as const },
            { label: "Kanban", value: "kanban" as const },
            { label: "Pages", value: "pages" as const },
          ]
        : [
            { label: "Grid", value: "grid" as const },
            { label: "Kanban", value: "kanban" as const },
            { label: "Pages", value: "pages" as const },
          ];

  const sidebarTreeSection: SidebarTreeSection | undefined =
    sidebarContextTree.length > 0 ||
    (activeDomain !== "ontology" && activeKind === "context")
      ? {
          title: "Contexts",
          emptyText: "No contexts yet",
          nodes: sidebarContextTree,
          activeNodeId: selectedContextId,
          onSelectNode: (id) => handleSelectContext(id),
          onClickTitle: handleOpenContextsOutliner,
          titleActive: activeKind === "context" && !selectedContextId,
          onMoveNode: handleMoveContext,
          renamingNodeId: renamingContextId,
          onCommitRename: (id, nextName) => {
            setRenamingContextId(null);
            const target = contextById.get(id);
            if (target) {
              updateEntityMutation.mutate({ entity: target, name: nextName });
            }
          },
          onCancelRename: () => setRenamingContextId(null),
          onAdd: () => {
            setCreateKindOverride("context");
            setCreateParentContextId(null);
            setCreateOpen(true);
          },
          addLabel: "New Context",
          renderNodeContextMenu: (node) => {
            const ctx = contextById.get(node.id);
            if (!ctx) {
              return { menu: { items: [] } };
            }
            return {
              topActions: [
                {
                  key: "copy-link",
                  label: "Copy link",
                  onClick: () => handleCopyEntityLink(ctx),
                },
                {
                  key: "copy-code",
                  label: "Copy ID",
                  onClick: () => handleCopyEntityCode(ctx),
                },
                {
                  key: "open-new-tab",
                  label: "New tab",
                  onClick: () => handleOpenInNewTab(ctx),
                },
              ],
              menu: {
                items: [
                  {
                    key: "open",
                    label: "Open details",
                    icon: <IconPopOut size={14} />,
                  },
                  {
                    key: "add-sub",
                    label: "Add sub-context",
                    icon: <IconAdd size={14} />,
                  },
                  {
                    key: "rename",
                    label: "Rename",
                    icon: <IconRename size={14} />,
                  },
                  { type: "divider" },
                  {
                    key: "archive",
                    label: ctx.archivedAt ? "Unarchive" : "Archive",
                    icon: <IconArchive size={14} />,
                  },
                  {
                    key: "delete",
                    label: "Delete",
                    icon: <IconTrash size={14} />,
                    danger: true,
                  },
                ],
                onClick: ({ key }) => {
                  if (key === "open") {
                    setSelectedEntityId(ctx.id);
                  } else if (key === "add-sub") {
                    setCreateKindOverride("context");
                    setCreateParentContextId(ctx.id);
                    setCreateOpen(true);
                  } else if (key === "rename") {
                    setRenamingContextId(ctx.id);
                  } else if (key === "archive") {
                    handleToggleArchive(ctx);
                    if (!ctx.archivedAt && selectedContextId === ctx.id) {
                      selectContext(null);
                    }
                  } else if (key === "delete") {
                    modal.confirm({
                      title: "Delete this context?",
                      content: `"${ctx.name}" will be removed.`,
                      okText: "Delete",
                      okButtonProps: { danger: true },
                      cancelText: "Cancel",
                      onOk: () => {
                        handleDeleteEntity(ctx);
                        if (selectedContextId === ctx.id) {
                          selectContext(null);
                        }
                      },
                    });
                  }
                },
              },
            };
          },
        }
      : undefined;

  const resolvedSelectedEntity =
    selectedEntity ??
    (selectedEntityId ? (contextById.get(selectedEntityId) ?? null) : null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const commandContexts = useMemo(() => {
    const activeContexts = Array.from(contextById.values()).filter(
      (ctx) => !ctx.deletedAt && !ctx.archivedAt,
    );
    return activeContexts.map((ctx) => ({
      id: ctx.id,
      label: ctx.name,
      path: getContextBreadcrumbs(ctx.id, activeContexts, relationships)
        .map((c) => c.name)
        .join(" / "),
    }));
  }, [contextById, relationships]);

  const commandTasks = useMemo(
    () =>
      allTaskEntities.map((t) => ({
        id: t.id,
        code: t.code,
        name: t.name,
        status: t.status,
      })),
    [allTaskEntities],
  );

  const commandQuickActions = useMemo<CommandPaletteQuickAction[]>(
    () => [
      {
        id: "all-tasks",
        label: "All Tasks",
        onSelect: () => {
          handleSetTrashOpen(false);
          const taskPersp = activeDomainSpec.perspectives.find(
            (p) => p.target?.kind === "task",
          );
          if (taskPersp) {
            selectPerspective(taskPersp.id, activeDomain);
          }
        },
      },
      {
        id: "no-context",
        label: "No Context",
        onSelect: () => {
          handleSetTrashOpen(false);
          const noCtxPersp = activeDomainSpec.perspectives.find(
            (p) => p.target?.unassignedOnly,
          );
          if (noCtxPersp) {
            selectPerspective(noCtxPersp.id, activeDomain);
          }
        },
      },
      {
        id: "manage-contexts",
        label: "Manage Contexts",
        onSelect: () => handleOpenContextsOutliner(),
      },
      {
        id: "open-trash",
        label: "Open Trash",
        onSelect: () => handleSetTrashOpen(true),
      },
      {
        id: "new-task",
        label: "New Task",
        onSelect: () => {
          setCreateKindOverride("task");
          setCreateParentContextId(selectedContextId);
          setCreateParentTask(null);
          setCreateOpen(true);
        },
      },
      {
        id: "new-context",
        label: "New Context",
        onSelect: () => {
          setCreateKindOverride("context");
          setCreateParentContextId(null);
          setCreateParentTask(null);
          setCreateOpen(true);
        },
      },
      {
        id: "view-outliner",
        label: "Switch to Outliner",
        onSelect: () => {
          handleSetTrashOpen(false);
          setActiveKind("task");
          setViewMode("outliner");
        },
      },
      {
        id: "view-calendar",
        label: "Switch to Calendar",
        onSelect: () => {
          handleSetTrashOpen(false);
          setActiveKind("task");
          setViewMode("calendar");
        },
      },
      {
        id: "view-kanban",
        label: "Switch to Kanban",
        onSelect: () => {
          handleSetTrashOpen(false);
          setActiveKind("task");
          setViewMode("kanban");
        },
      },
    ],
    [
      activeDomain,
      activeDomainSpec.perspectives,
      handleOpenContextsOutliner,
      handleSetTrashOpen,
      selectPerspective,
      selectedContextId,
      setActiveKind,
      setViewMode,
    ],
  );

  const getTaskContextLabels = useCallback(
    (task: Task): readonly string[] => {
      const cids = getEntityContextIds(task, relationships);
      return cids
        .map((cid) => contextById.get(cid)?.name)
        .filter(
          (name): name is string => typeof name === "string" && name.length > 0,
        );
    },
    [contextById, relationships],
  );

  const getTaskContextLabel = useCallback(
    (task: Task): string | null => {
      if (!task.contextId) {
        return null;
      }
      if (selectedContextId && task.contextId === selectedContextId) {
        return null;
      }
      return contextById.get(task.contextId)?.name ?? null;
    },
    [contextById, selectedContextId],
  );

  const effectivePerspectiveId =
    selectedContextId ||
    (activeKind === "context" && sidebarContextTree.length > 0)
      ? ""
      : activePerspectiveId;

  const displayError =
    errorMsg ??
    (queryError
      ? queryError instanceof Error
        ? queryError.message
        : String(queryError)
      : null);

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        backgroundColor: "#0c0c0c",
      }}
    >
      <AppSidebar
        domains={WORK_DOMAINS}
        extensibleLenses={extensibleLenses}
        activeDomain={activeDomain}
        activePerspectiveId={effectivePerspectiveId}
        userLabel={userLabel}
        onSignOut={onSignOut}
        onSelectDomain={handleSelectDomain}
        onSelectPerspective={handleSelectPerspective}
        treeSection={sidebarTreeSection}
        role={auth.role}
        roleOptions={ROLE_OPTIONS}
        onChangeRole={
          onChangeRole
            ? (role) => {
                setErrorMsg(null);
                onChangeRole(role as RoleTier);
              }
            : undefined
        }
        trashCount={trashItems.length}
        trashActive={trashOpen}
        onOpenTrash={() => handleSetTrashOpen(true)}
        showTaskOperationTooltips={showTaskOperationTooltips}
        onToggleShowTaskOperationTooltips={
          handleToggleShowTaskOperationTooltips
        }
        accentOptions={ACCENT_COLOR_PRESETS}
        activeAccentId={activeAccentColor.id}
        onSelectAccent={handleSelectAccent}
      />

      <main
        style={{
          position: "relative",
          flex: 1,
          minWidth: 0,
          padding: 0,
          backgroundColor: "#0c0c0c",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          ...(isPlaceholderPerspective && !trashOpen
            ? {
                alignItems: "center",
                justifyContent: "center",
              }
            : {}),
        }}
      >
        {trashOpen ? (
          <TrashView
            items={trashItems}
            isLoading={trashQuery.isLoading}
            auth={effectiveAuth}
            client={client}
            onBack={() => handleSetTrashOpen(false)}
            onRefresh={() => void trashQuery.refetch()}
            onViewEntity={(item) => {
              handleSetTrashOpen(false);
              if (item.entityKind === "document") {
                setSelectedDocId(item.id);
                setViewMode("pages");
              } else if (item.entityKind === "context") {
                selectContext(item.id);
                setSelectedEntityId(item.id);
              } else {
                setSelectedEntityId(item.id);
              }
            }}
          />
        ) : isPlaceholderPerspective ? (
          <div
            style={{
              maxWidth: 420,
              width: "100%",
              padding: "28px 24px",
              borderRadius: 8,
              backgroundColor: "#141414",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontSize: "var(--fs-meta)",
                color: "var(--text-4)",
                marginBottom: 6,
              }}
            >
              {activeDomainSpec.label}
            </div>
            <div
              style={{
                fontSize: "var(--fs-section)",
                fontWeight: 600,
                color: "var(--text-1)",
                marginBottom: 8,
              }}
            >
              {activePerspective.label}
            </div>
            <div
              style={{
                fontSize: "var(--fs-pill)",
                color: "var(--text-3)",
                lineHeight: "20px",
              }}
            >
              {activePerspective.placeholderNote ??
                "Pending Ontology definition"}
            </div>
          </div>
        ) : (
          <>
            <div
              style={{
                padding: "0 16px",
                borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              {(selectedContextBreadcrumb.singleChain.length > 0 ||
                selectedContextBreadcrumb.peers.length > 0 ||
                selectedContextBreadcrumbs.length > 0 ||
                (activeKind === "task" && focusedTaskId)) && (
                <WorkbenchBreadcrumb
                  contextBreadcrumb={selectedContextBreadcrumb}
                  contextBreadcrumbs={selectedContextBreadcrumbs}
                  taskBreadcrumbs={
                    activeKind === "task" && focusedTaskId
                      ? taskBreadcrumbs
                      : []
                  }
                  activeDetailId={
                    (activeKind === "task" ? focusedTaskId : null) ??
                    selectedContextId
                  }
                  onClearScope={() => {
                    setFocusedTaskId(null);
                    handleSelectContext(null);
                  }}
                  onSelectContext={handleSelectContext}
                  onSelectTaskId={setFocusedTaskId}
                  onOpenDetails={setSelectedEntityId}
                />
              )}

              <ViewTopBar
                viewMode={viewMode}
                viewOptions={viewOptions}
                onChangeViewMode={setViewMode}
                showTaskControls={activeKind === "task" && viewMode !== "pages"}
                showOutlinerControls={
                  activeKind === "task" && viewMode === "outliner"
                }
                groupBy={groupBy}
                groupByOptions={GROUP_BY_OPTIONS}
                onChangeGroupBy={(next) => setGroupBy(next as TaskGroupBy)}
                subtasksDisplayMode={subtasksDisplayMode}
                onChangeSubtasksDisplayMode={setSubtasksDisplayMode}
                visibility={visibility}
                visibilityOptions={[
                  { label: "Available", value: "available" },
                  { label: "Remaining", value: "remaining" },
                  { label: "Completed", value: "completed" },
                  { label: "All", value: "all" },
                ]}
                onChangeVisibility={(next) =>
                  setVisibility(next as TaskVisibilityFilter)
                }
                filterQuery={filter}
                onChangeFilterQuery={setFilter}
                filterFields={TASK_FILTER_FIELDS as any}
                filterParticipants={participants.map((p) => ({
                  id: p.id,
                  name: p.name,
                }))}
                filterContexts={Array.from(contextById.values()).map((c) => ({
                  id: c.id,
                  name: c.name,
                }))}
                showClosed={showClosed}
                onToggleShowClosed={() => setShowClosed((prev) => !prev)}
                showArchived={showArchived}
                onToggleShowArchived={() => setShowArchived((prev) => !prev)}
                dimUnavailable={dimUnavailable}
                onToggleDimUnavailable={toggleDimUnavailable}
                dimFinalized={dimFinalized}
                onToggleDimFinalized={() =>
                  setDimFinalized((prev: boolean) => !prev)
                }
                suspendedGroupMode={suspendedGroupMode}
                onToggleSuspendedGroupMode={() =>
                  setSuspendedGroupMode((prev: SuspendedGroupMode) =>
                    prev === "combined" ? "with_source" : "combined",
                  )
                }
                ownerDisplayMode={ownerDisplayMode}
                onToggleOwnerDisplayMode={() =>
                  setOwnerDisplayMode((prev: OwnerDisplayMode) =>
                    prev === "avatar_only" ? "avatar_name" : "avatar_only",
                  )
                }
                globalFilter={globalFilter}
                onGlobalFilterChange={setGlobalFilter}
                showNotes={showNotes}
                onToggleShowNotes={toggleShowNotes}
                showContextBadge={showContextBadge}
                onToggleShowContextBadge={() =>
                  setShowContextBadge((prev) => !prev)
                }
                showDependencyBadges={showDependencyBadges}
                onToggleShowDependencyBadges={() =>
                  setShowDependencyBadges((prev) => !prev)
                }
                showSubtaskBadge={showSubtaskBadge}
                onToggleShowSubtaskBadge={() =>
                  setShowSubtaskBadge((prev) => !prev)
                }
                sortDir={sortDir}
                onToggleSortDir={handleToggleSortDir}
                monochromeBullets={monochromeBullets}
                onToggleMonochromeBullets={handleToggleMonochromeBullets}
                statusGroupOrder={statusGroupOrder}
                onToggleStatusGroupOrder={handleToggleStatusGroupOrder}
                isViewDirty={isViewDirty}
                autosaveView={autosaveView}
                onSaveView={saveCurrentView}
                onToggleAutosaveView={toggleAutosaveView}
                onRevertView={revertCurrentView}
                isCustomPinned={isCustomPinned}
                onTogglePinCustom={togglePinCustom}
                activePresetId={activePresetId}
                isPresetModified={isPresetModified}
                viewPresets={allViewPresets}
                onSelectPreset={selectPreset}
                onResetToActivePreset={resetToActivePreset}
                onSaveCurrentToContextCustom={saveCurrentToContextCustom}
                onSaveCurrentAsNewPreset={handleSaveCurrentAsNewPreset}
                onDeleteCustomPreset={deleteCustomPreset}
                globalColumnPresets={globalColumnPresets}
                activeColumnPresetId={columnPresetId}
                onSelectColumnPreset={selectColumnPreset}
                visibleColumns={visibleColumns}
                onToggleColumn={toggleColumnOnActivePreset}
                onUpdateColumnPreset={updateColumnPreset}
                onResetColumnPreset={resetColumnPreset}
                onDeleteColumnPreset={deleteColumnPreset}
                onCreateColumnPreset={handleCreateColumnPreset}
                onCopyViewOptions={handleCopyViewOptions}
                onPasteViewOptions={() => setPasteModalOpen(true)}
                hasClipboardViewOptions={hasClipboardViewOptions}
                onOpenPushModal={() => setPushModalOpen(true)}
                canPushToChildren={childCandidates.length > 0}
                onOpenPullModal={() => setPullModalOpen(true)}
                canPullFromParent={ancestorCandidates.length > 0}
                newLabel={
                  activeKind === "task"
                    ? "Add Task"
                    : activeKind === "asset"
                      ? "Add Asset"
                      : "Add Context"
                }
                onClickNew={() => {
                  setCreateParentTask(null);
                  setCreateOpen(true);
                }}
              />
            </div>

            {displayError && (
              <div style={{ padding: "8px 16px 0" }}>
                <Alert
                  type="error"
                  showIcon
                  closable
                  onClose={() => setErrorMsg(null)}
                  title={displayError}
                  style={{ marginBottom: 8 }}
                />
              </div>
            )}

            <div
              style={{
                flex: 1,
                minHeight: 0,
                overflow: viewMode === "pages" ? "hidden" : "auto",
                display: "flex",
                flexDirection: "column",
                padding: viewMode === "pages" ? 0 : "0 16px 16px",
              }}
            >
              <WorkbenchContent
                client={client}
                spinning={
                  isPending ||
                  (entities.length > 0 && isFetching) ||
                  (activeKind === "task" && isFetchingRels)
                }
                activeKind={activeKind}
                viewMode={viewMode}
                auth={effectiveAuth}
                onOpenTrash={() => handleSetTrashOpen(true)}
                selectedContextId={selectedContextId}
                defaultContextId={selectedContextId}
                contextOptions={commandContexts}
                selectedDocId={selectedDocId}
                onSelectDocId={setSelectedDocId}
                groupBy={groupBy}
                subtasksDisplayMode={subtasksDisplayMode}
                dimUnavailable={dimUnavailable}
                dimFinalized={dimFinalized}
                ownerDisplayMode={ownerDisplayMode}
                globalFilter={globalFilter}
                onGlobalFilterChange={setGlobalFilter}
                showNotes={showNotes}
                showDescriptions={showNotes}
                showContextBadge={showContextBadge}
                showDependencyBadges={showDependencyBadges}
                showSubtaskBadge={showSubtaskBadge}
                monochromeBullets={monochromeBullets}
                onExpandAll={expandAll}
                onCollapseAll={() => collapseAll(allParentTaskIds)}
                visibleColumns={visibleColumns}
                showActionTooltips={showTaskOperationTooltips}
                collapsedTaskIds={collapsedTaskIds}
                onToggleCollapseTask={handleToggleCollapseTask}
                onExpandSubtasks={handleExpandSubtasks}
                onCollapseSubtasks={handleCollapseSubtasks}
                focusedTaskId={focusedTaskId}
                showClosed={showClosed}
                boardRevision={boardRevision}
                collabWsUrl={collabWsUrl}
                taskTreeGroups={taskTreeGroups}
                allTaskEntities={allTaskEntities}
                getTaskContextLabel={getTaskContextLabel}
                getTaskContextLabels={getTaskContextLabels}
                relationships={relationships}
                composerFields={composerFields}
                onChangeComposerFields={updateComposerFields}
                entityById={entityById}
                selectedTaskIds={selectedTaskIds}
                onSelectionChange={(ids) => setSelectedTaskIds(new Set(ids))}
                onToggleSelectTask={handleToggleSelectTask}
                onSelectEntityId={setSelectedEntityId}
                onFocusTask={handleFocusTask}
                onCopyLink={handleCopyEntityLink}
                onCopyMarkdownLink={handleCopyMarkdownLink}
                onCopyCode={handleCopyEntityCode}
                onOpenInNewTab={handleOpenInNewTab}
                onOpenInDrawer={handleOpenInDrawer}
                onToggleArchive={handleToggleArchive}
                onDeleteTask={handleDeleteEntity}
                onRenameTask={(task, nextName) => {
                  updateEntityMutation.mutate({ entity: task, name: nextName });
                }}
                onUpdateDescription={(task, nextDescription) => {
                  updateEntityMutation.mutate({
                    entity: task,
                    description: nextDescription,
                  });
                }}
                onCreateSubtask={handleQuickCreateSubtask}
                onCreateTaskInGroup={handleQuickCreateTaskInGroup}
                onTransitionStatus={(task, toStatus) => {
                  transitionMutation.mutate({ entity: task, toStatus });
                }}
                onTransitionEntityStatus={(entity, toStatus) => {
                  transitionMutation.mutate({ entity, toStatus });
                }}
                onChangePriority={(task, priority) => {
                  updateEntityMutation.mutate({
                    entity: task,
                    priority: priority as TaskPriority,
                  });
                }}
                onUpdateSchedule={(task, patch) => {
                  updateEntityMutation.mutate({
                    entity: task,
                    schedulePatch: patch,
                  });
                }}
                onMoveTask={handleMoveTask}
                onConvertTaskToContext={(task, contextType) =>
                  void handleConvertTaskToContext(
                    task,
                    contextType as ContextType,
                  )
                }
                onExecuteTaskOperation={handleExecuteTaskOperation}
                participants={participants}
                onAssignTaskContext={(task, contextId, contextLabel) => {
                  updateEntityMutation.mutate({ entity: task, contextId });
                  if (contextLabel) {
                    void message.success(`Moved to ${contextLabel}`);
                  }
                }}
                externalLinkRules={externalLinkRules}
                onSaveExternalLinkRules={(nextRules) => {
                  setExternalLinkRules(nextRules);
                  saveExternalLinkRules(nextRules);
                }}
                onSaveTaskExternalLinks={async (task, nextLinks) => {
                  await client.setEntityExternalLinks(
                    task.id,
                    nextLinks,
                    effectiveAuth,
                  );
                  await queryClient.invalidateQueries({
                    queryKey: ["entities"],
                  });
                }}
                gridRows={gridRows}
                onCellUpdate={handleCellUpdate}
                calendarItems={calendarItems}
                calendarRevision={calendarRevision}
                workCalendarConfig={workCalendarConfig}
                onAddOverride={handleAddOverride}
                onRemoveOverride={handleRemoveOverride}
                onSelectCalendarItem={handleSelectCalendarItem}
                onRescheduleCalendarItem={handleRescheduleCalendarItem}
                kanbanColumns={kanbanColumns}
                kanbanCards={kanbanCards}
                onMoveCard={handleMoveCard}
                contextTreeNodes={contextTreeNodes}
                taskCountsByContextId={taskCountsByContextId}
                onOpenContextTasks={(ctx) => handleSelectContext(ctx.id)}
                onAddSubContext={(parentCtx) => {
                  setCreateKindOverride("context");
                  setCreateParentContextId(parentCtx.id);
                  setCreateOpen(true);
                }}
                onRenameContext={(ctx, nextName) => {
                  updateEntityMutation.mutate({ entity: ctx, name: nextName });
                }}
                onTransitionContextStatus={(ctx, toStatus) => {
                  transitionMutation.mutate({ entity: ctx, toStatus });
                }}
                onMoveContext={handleMoveContext}
                onSaveContextExternalLinks={async (ctx, nextLinks) => {
                  await client.setEntityExternalLinks(
                    ctx.id,
                    nextLinks,
                    effectiveAuth,
                  );
                  await queryClient.invalidateQueries({
                    queryKey: ["entities"],
                  });
                }}
              />
            </div>
          </>
        )}
        <ActionToastHost toasts={toasts} onDismiss={dismissToast} />
      </main>

      <EntityDetailView
        entity={resolvedSelectedEntity}
        client={client}
        auth={effectiveAuth}
        dimFinalized={dimFinalized}
        ownerDisplayMode={ownerDisplayMode}
        showActionTooltips={showTaskOperationTooltips}
        defaultContextId={
          resolvedSelectedEntity?.entityKind === "task"
            ? (resolvedSelectedEntity as Task).contextId
            : selectedContextId
        }
        contextOptions={commandContexts}
        allTasks={allTaskEntities}
        relationships={relationships}
        containerMode={detailMode}
        onContainerModeChange={setDetailMode}
        onClose={() => setSelectedEntityId(null)}
        onUpdated={handleDrawerUpdated}
        onSelectEntityId={setSelectedEntityId}
        onSelectContext={handleSelectContext}
        onFocusTask={handleFocusTask}
        onCopyLink={handleCopyEntityLink}
        onCopyMarkdownLink={handleCopyMarkdownLink}
        onCopyCode={handleCopyEntityCode}
        onOpenInNewTab={handleOpenInNewTab}
        onOpenInDrawer={handleOpenInDrawer}
        onToggleArchive={handleToggleArchive}
        onDeleteEntity={handleDeleteEntity}
        onRenameTask={(task, nextName) => {
          updateEntityMutation.mutate({ entity: task, name: nextName });
        }}
        onCreateSubtask={handleQuickCreateSubtask}
        onTransitionTaskStatus={(task, toStatus) => {
          transitionMutation.mutate({ entity: task, toStatus });
        }}
        onChangeTaskPriority={(task, priority) => {
          updateEntityMutation.mutate({
            entity: task,
            priority: priority as TaskPriority,
          });
        }}
        onMoveTask={handleMoveTask}
        onRelationshipsChanged={() => {
          void queryClient.invalidateQueries({ queryKey: ["relationships"] });
          void queryClient.invalidateQueries({ queryKey: ["entities"] });
        }}
        onNavigateToDocument={(docId, docContextId) => {
          setSelectedEntityId(null);
          if (docContextId && selectedContextId) {
            const isDescendant =
              docContextId === selectedContextId ||
              getDescendantContextIds(
                selectedContextId,
                Array.from(contextById.values()),
                relationships,
              ).has(docContextId);
            if (!isDescendant) {
              setSelectedContextId(docContextId);
            }
          }
          setViewMode("pages");
          setSelectedDocId(docId);
          void queryClient.invalidateQueries({ queryKey: ["documents"] });
          void queryClient.invalidateQueries({ queryKey: ["relationships"] });
          void queryClient.invalidateQueries({ queryKey: ["entities"] });
          message.success("Promoted notes to Page");
        }}
        composerVisibleFields={composerFields}
        composerFieldOptions={QUICK_TASK_FIELD_REGISTRY}
        onChangeComposerFields={updateComposerFields}
        taskTypeOptions={TASK_TYPES}
      />

      <CreateEntityModal
        open={createOpen}
        kind={createKindOverride ?? activeKind}
        parentTask={createParentTask}
        initialParentContextId={createParentContextId}
        client={client}
        auth={effectiveAuth}
        onCancel={() => {
          setCreateOpen(false);
          setCreateKindOverride(null);
          setCreateParentContextId(null);
          setCreateParentTask(null);
        }}
        onCreated={async () => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["entities"] }),
            queryClient.invalidateQueries({ queryKey: ["relationships"] }),
          ]);
        }}
      />

      {!trashOpen &&
        activeKind === "task" &&
        (viewMode === "outliner" || viewMode === "grid") &&
        selectedTaskIds.size > 0 && (
          <WorkbenchBulkBar
            selectedTaskIds={selectedTaskIds}
            entityById={entityById}
            client={client}
            auth={effectiveAuth}
            onTransitionStatus={(entity, toStatus) => {
              transitionMutation.mutate({ entity, toStatus });
            }}
            onChangePriority={(entity, priority) => {
              updateEntityMutation.mutate({ entity, priority });
            }}
            onArchive={(entity) => {
              archiveMutation.mutate({ entity, archived: true });
            }}
            onDelete={(entity) => {
              deleteEntityMutation.mutate({ entity });
            }}
            onClearSelection={() => setSelectedTaskIds(new Set())}
          />
        )}

      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        contexts={commandContexts}
        tasks={commandTasks}
        quickActions={commandQuickActions}
        onSelectContext={(contextId) => handleSelectContext(contextId)}
        onSelectTask={(taskId) => {
          handleSetTrashOpen(false);
          setSelectedEntityId(taskId);
        }}
      />

      <PasteViewOptionsModal
        open={pasteModalOpen}
        onClose={() => setPasteModalOpen(false)}
        currentOptions={currentViewOptions}
        onApply={(opts) => {
          pasteViewOptions(opts);
          message.success("View options pasted");
        }}
      />

      <PushViewOptionsModal
        open={pushModalOpen}
        onClose={() => setPushModalOpen(false)}
        currentOptions={currentViewOptions}
        childCandidates={childCandidates}
        viewConfigs={viewConfigs}
        onPush={async (targetScopeKeys, syncColumnPreset) => {
          await pushViewOptionsToTargets(targetScopeKeys, syncColumnPreset);
          message.success(
            `Pushed view options to ${targetScopeKeys.length} child context(s)`,
          );
        }}
      />

      <PullViewOptionsModal
        open={pullModalOpen}
        onClose={() => setPullModalOpen(false)}
        currentOptions={currentViewOptions}
        ancestorCandidates={ancestorCandidates}
        viewConfigs={viewConfigs}
        onPull={async (sourceScopeKey, syncColumnPreset) => {
          await pullViewOptionsFromTarget(sourceScopeKey, syncColumnPreset);
          message.success("Pulled view options from parent context");
        }}
      />
    </div>
  );
}

export function WorkbenchPage(props: WorkbenchPageProps) {
  return (
    <UndoProvider>
      <WorkbenchPageInner {...props} />
    </UndoProvider>
  );
}
