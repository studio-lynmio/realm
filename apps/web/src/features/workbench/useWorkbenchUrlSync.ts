import { useCallback, useEffect, useMemo, useState } from "react";
import type { RuleGroupType } from "react-querybuilder";
import { getDescendantContextIds } from "../../domain/docTree";
import {
  type ExternalLinkRule,
  loadExternalLinkRules,
  saveExternalLinkRules,
} from "../../domain/externalLinks";
import type { TaskVisibilityFilter } from "../../domain/taskAvailability";
import {
  getContextBreadcrumbs,
  type TaskGroupBy,
  type TaskTreeNode,
} from "../../domain/taskTree";
import type {
  Context,
  ContextType,
  Relationship,
  RoleTier,
  SortDirection,
  Task,
  TaskSortBy,
} from "../../domain/types";
import {
  ACCENT_COLOR_PRESETS,
  loadAccentColor,
  loadShowTaskOperationTooltips,
  saveAccentColor,
  saveShowTaskOperationTooltips,
} from "../../domain/userPreferences";
import {
  type ActionsColumnConfig,
  buildViewScopeKey,
  DEFAULT_ACTIONS_COLUMN_CONFIG,
  DEFAULT_STATUS_COLUMN_CONFIG,
  type OwnerDisplayMode,
  readViewOptionsClipboard,
  type StatusColumnConfig,
  type SuspendedGroupMode,
} from "../../domain/viewSettings";
import type {
  WorkDomainId,
  WorkDomainSpec,
} from "../../domain/workbenchLenses";
import type { CommandPaletteQuickAction } from "../../ui/CommandPalette";
import type { ParentTaskRef } from "../CreateEntityModal";
import type { ViewMode } from "./useWorkbenchUrlState";
import type { ContextSyncCandidate } from "./ViewSettingsSyncModal";

export function collectDescendantIds(
  nodes: TaskTreeNode[],
  targetId: string,
): string[] {
  const result: string[] = [];
  function search(list: TaskTreeNode[]): boolean {
    for (const node of list) {
      if (node.task.id === targetId) {
        if (node.subRows) gather(node.subRows);
        return true;
      }
      if (node.subRows && search(node.subRows)) return true;
    }
    return false;
  }
  function gather(children: TaskTreeNode[]) {
    for (const c of children) {
      result.push(c.task.id);
      if (c.subRows) gather(c.subRows);
    }
  }
  search(nodes);
  return result;
}

export interface UseWorkbenchUrlSyncParams {
  activeDomain: WorkDomainId;
  activePerspectiveId: string;
  selectedContextId: string | null;
  activeKind: string;
  viewMode: ViewMode;
  focusedTaskId: string | null;
  groupBy: TaskGroupBy;
  visibility: TaskVisibilityFilter;
  showClosed: boolean;
  showArchived: boolean;
  selectedEntityId: string | null;
  selectedDocId: string | null;
}

export function useWorkbenchUrlSync({
  activeDomain,
  activePerspectiveId,
  selectedContextId,
  activeKind,
  viewMode,
  focusedTaskId,
  groupBy,
  visibility,
  showClosed,
  showArchived,
  selectedEntityId,
  selectedDocId,
}: UseWorkbenchUrlSyncParams) {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams();
    params.set("domain", activeDomain);
    params.set("perspective", activePerspectiveId);
    if (selectedContextId) params.set("context", selectedContextId);
    params.set("kind", activeKind);
    params.set("view", viewMode);
    if (focusedTaskId) params.set("focus", focusedTaskId);
    if (groupBy !== "status") params.set("groupBy", groupBy);
    if (visibility !== "remaining") params.set("visibility", visibility);
    if (showClosed) params.set("showClosed", "true");
    if (showArchived) params.set("showArchived", "true");
    if (selectedEntityId) params.set("entity", selectedEntityId);
    if (selectedDocId) params.set("doc", selectedDocId);

    const isTrash =
      new URLSearchParams(window.location.search).get("trash") === "1";
    if (isTrash) params.set("trash", "1");

    const newQuery = params.toString();
    const newUrl = `${window.location.pathname}${newQuery ? `?${newQuery}` : ""}${window.location.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;

    if (newUrl !== currentUrl) {
      window.history.replaceState(null, "", newUrl);
    }
  }, [
    activeDomain,
    activePerspectiveId,
    selectedContextId,
    activeKind,
    viewMode,
    focusedTaskId,
    groupBy,
    visibility,
    showClosed,
    showArchived,
    selectedEntityId,
    selectedDocId,
  ]);
}

export function useWorkbenchTrash() {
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

  return {
    trashOpen,
    handleSetTrashOpen,
  };
}

export function useWorkbenchPreferences(role: RoleTier) {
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
    () => loadShowTaskOperationTooltips(role),
  );

  const handleToggleShowTaskOperationTooltips = useCallback((show: boolean) => {
    setShowTaskOperationTooltips(show);
    saveShowTaskOperationTooltips(show);
  }, []);

  useEffect(() => {
    setShowTaskOperationTooltips(loadShowTaskOperationTooltips(role));
  }, [role]);

  const [externalLinkRules, setExternalLinkRules] = useState<
    ExternalLinkRule[]
  >(() => loadExternalLinkRules());

  const handleSaveExternalLinkRules = useCallback(
    (nextRules: ExternalLinkRule[]) => {
      setExternalLinkRules(nextRules);
      saveExternalLinkRules(nextRules);
    },
    [],
  );

  return {
    activeAccentColor,
    handleSelectAccent,
    showTaskOperationTooltips,
    handleToggleShowTaskOperationTooltips,
    externalLinkRules,
    handleSaveExternalLinkRules,
  };
}

export function useWorkbenchViewOptionsState() {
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
  const [actionsColumnConfig, setActionsColumnConfig] =
    useState<ActionsColumnConfig>(DEFAULT_ACTIONS_COLUMN_CONFIG);
  const [statusColumnConfig, setStatusColumnConfig] =
    useState<StatusColumnConfig>(DEFAULT_STATUS_COLUMN_CONFIG);

  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pushModalOpen, setPushModalOpen] = useState(false);
  const [pullModalOpen, setPullModalOpen] = useState(false);

  return {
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
    statusGroupOrder,
    setStatusGroupOrder,
    filter,
    setFilter,
    dimFinalized,
    setDimFinalized,
    suspendedGroupMode,
    setSuspendedGroupMode,
    ownerDisplayMode,
    setOwnerDisplayMode,
    globalFilter,
    setGlobalFilter,
    actionsColumnConfig,
    setActionsColumnConfig,
    statusColumnConfig,
    setStatusColumnConfig,
    pasteModalOpen,
    setPasteModalOpen,
    pushModalOpen,
    setPushModalOpen,
    pullModalOpen,
    setPullModalOpen,
  };
}

export function useWorkbenchCollapseHelpers(
  taskTreeGroups: Array<{ nodes: TaskTreeNode[] }>,
  toggleCollapseTask: (
    taskId: string,
    recursive?: boolean,
    descendants?: string[],
  ) => void,
  expandSubtasks: (taskId: string, descendants: string[]) => void,
  collapseSubtasks: (taskId: string, descendants: string[]) => void,
) {
  const allParentTaskIds = useMemo(() => {
    const ids: string[] = [];
    function walk(node: TaskTreeNode) {
      if (node.subRows && node.subRows.length > 0) {
        ids.push(node.task.id);
        for (const child of node.subRows) walk(child);
      }
    }
    for (const grp of taskTreeGroups) for (const node of grp.nodes) walk(node);
    return ids;
  }, [taskTreeGroups]);

  const handleToggleCollapseTask = useCallback(
    (taskId: string, recursive = false) => {
      if (recursive) {
        const allGroupNodes = taskTreeGroups.flatMap((g) => g.nodes);
        toggleCollapseTask(
          taskId,
          true,
          collectDescendantIds(allGroupNodes, taskId),
        );
      } else {
        toggleCollapseTask(taskId, false);
      }
    },
    [taskTreeGroups, toggleCollapseTask],
  );

  const handleExpandSubtasks = useCallback(
    (taskId: string) => {
      const allGroupNodes = taskTreeGroups.flatMap((g) => g.nodes);
      expandSubtasks(taskId, collectDescendantIds(allGroupNodes, taskId));
    },
    [taskTreeGroups, expandSubtasks],
  );

  const handleCollapseSubtasks = useCallback(
    (taskId: string) => {
      const allGroupNodes = taskTreeGroups.flatMap((g) => g.nodes);
      collapseSubtasks(taskId, collectDescendantIds(allGroupNodes, taskId));
    },
    [taskTreeGroups, collapseSubtasks],
  );

  return {
    allParentTaskIds,
    handleToggleCollapseTask,
    handleExpandSubtasks,
    handleCollapseSubtasks,
  };
}

export interface UseWorkbenchCandidatesParams {
  selectedContextId: string | null;
  selectedContextBreadcrumbs: Array<{
    id: string;
    name: string;
    contextType?: ContextType | null;
  }>;
  contextById: Map<string, Context>;
  relationships: readonly Relationship[];
  activeDomain: WorkDomainId;
  activePerspectiveId: string;
  viewMode: ViewMode;
  copyViewOptions: () => void;
}

export function useWorkbenchSyncCandidates({
  selectedContextId,
  selectedContextBreadcrumbs,
  contextById,
  relationships,
  activeDomain,
  activePerspectiveId,
  viewMode,
  copyViewOptions,
}: UseWorkbenchCandidatesParams) {
  const [clipboardRevision, setClipboardRevision] = useState(0);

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

  const handleCopyViewOptions = useCallback(() => {
    copyViewOptions();
    setClipboardRevision((r) => r + 1);
  }, [copyViewOptions]);

  const hasClipboardViewOptions = useMemo(() => {
    void clipboardRevision;
    return Boolean(readViewOptionsClipboard());
  }, [clipboardRevision]);

  return {
    ancestorCandidates,
    childCandidates,
    handleCopyViewOptions,
    hasClipboardViewOptions,
  };
}

export function useWorkbenchCommandPalette(
  contextById: Map<string, Context>,
  relationships: readonly Relationship[],
  allTaskEntities: readonly Task[],
  activeDomain: WorkDomainId,
  activeDomainSpec: WorkDomainSpec,
  handleSetTrashOpen: (open: boolean) => void,
  selectPerspective: (pId: string, dId?: WorkDomainId) => void,
  selectedContextId: string | null,
  setActiveKind: (k: "task" | "asset" | "context") => void,
  setViewMode: (v: ViewMode) => void,
  handleOpenContextsOutliner: () => void,
  setCreateKindOverride: (k: "task" | "asset" | "context" | null) => void,
  setCreateParentContextId: (cId: string | null) => void,
  setCreateParentTask: (ref: ParentTaskRef | null) => void,
  setCreateOpen: (open: boolean) => void,
  setBatchImportOpen: (open: boolean) => void,
) {
  const [commandOpen, setCommandOpen] = useState(false);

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
        id: "batch-import",
        label: "Batch Import (CSV / JSON)",
        onSelect: () => setBatchImportOpen(true),
      },
      {
        id: "all-tasks",
        label: "All Tasks",
        onSelect: () => {
          handleSetTrashOpen(false);
          const taskPersp = activeDomainSpec.perspectives.find(
            (p) => p.target?.kind === "task",
          );
          if (taskPersp) selectPerspective(taskPersp.id, activeDomain);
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
          if (noCtxPersp) selectPerspective(noCtxPersp.id, activeDomain);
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
      setBatchImportOpen,
      setCreateKindOverride,
      setCreateParentContextId,
      setCreateParentTask,
      setCreateOpen,
    ],
  );

  return {
    commandOpen,
    setCommandOpen,
    commandContexts,
    commandTasks,
    commandQuickActions,
  };
}
