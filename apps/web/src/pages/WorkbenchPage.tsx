import { UploadSimple } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, App as AntdApp } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../domain/client";
import { getDescendantContextIds } from "../domain/docTree";
import type { TaskVisibilityFilter } from "../domain/taskAvailability";
import { QUICK_TASK_FIELD_REGISTRY } from "../domain/taskFieldConfig";
import { TASK_FILTER_FIELDS } from "../domain/taskFilterFields";
import {
  countNonFinalDescendants,
  getEntityContextIds,
  type TaskGroupBy,
} from "../domain/taskTree";
import {
  type ContextType,
  type LensDefinition,
  type RoleTier,
  TASK_FUNCTIONAL_CLASSES,
  type Task,
  type TaskPriority,
} from "../domain/types";
import { ACCENT_COLOR_PRESETS } from "../domain/userPreferences";
import {
  OUTLINER_COLUMN_OPTIONS,
  type OwnerDisplayMode,
  type SuspendedGroupMode,
} from "../domain/viewSettings";
import {
  buildWorkDomainFromLens,
  findPerspective,
  getWorkDomain,
  WORK_DOMAINS,
} from "../domain/workbenchLenses";
import type { ParentTaskRef } from "../features/CreateEntityModal";
import { EntityDetailView } from "../features/entity-detail/EntityDetailView";
import { TrashView } from "../features/trash/TrashView";
import { UndoProvider, useUndo } from "../features/undo";
import { useOutlinerCollapseState } from "../features/workbench/useOutlinerCollapseState";
import { useWorkbenchActions } from "../features/workbench/useWorkbenchActions";
import { useWorkbenchCalendar } from "../features/workbench/useWorkbenchCalendar";
import { useWorkbenchData } from "../features/workbench/useWorkbenchData";
import { useWorkbenchMutations } from "../features/workbench/useWorkbenchMutations";
import { useWorkbenchUrlState } from "../features/workbench/useWorkbenchUrlState";
import {
  useWorkbenchCollapseHelpers,
  useWorkbenchCommandPalette,
  useWorkbenchPreferences,
  useWorkbenchSyncCandidates,
  useWorkbenchTrash,
  useWorkbenchUrlSync,
  useWorkbenchViewOptionsState,
} from "../features/workbench/useWorkbenchUrlSync";
import { useWorkbenchViewConfigs } from "../features/workbench/useWorkbenchViewConfigs";
import { WorkbenchBreadcrumb } from "../features/workbench/WorkbenchBreadcrumb";
import { WorkbenchBulkBar } from "../features/workbench/WorkbenchBulkBar";
import { WorkbenchContent } from "../features/workbench/WorkbenchContent";
import { WorkbenchModals } from "../features/workbench/WorkbenchModals";
import { WorkflowsWorkspaceView } from "../features/workflows";
import { ActionToastHost } from "../ui/ActionToastHost";
import {
  AppSidebar,
  type SidebarDomainId,
  type SidebarRoleOption,
  type SidebarTreeSection,
} from "../ui/AppSidebar";
import { CommandPalette } from "../ui/CommandPalette";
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
  { value: "studio_artist", shortLabel: "Artist", initial: "R" },
  { value: "studio_anon", shortLabel: "Anon", initial: "?" },
];

const GROUP_BY_OPTIONS: Array<{ label: string; value: TaskGroupBy }> = [
  { label: "Status", value: "status" },
  { label: "Lifecycle Phase", value: "lifecyclePhase" },
  { label: "Priority", value: "priority" },
  { label: "Context", value: "context" },
  { label: "None", value: "none" },
];

export interface WorkbenchPageProps {
  client: RealmDataClient;
  auth: AuthSessionContext;
  userLabel?: string | undefined;
  onSignOut?: (() => void) | undefined;
  collabWsUrl?: string | null | undefined;
  onChangeRole?: ((role: RoleTier) => void) | undefined;
}

function WorkbenchPageInner({
  client,
  auth,
  userLabel,
  onSignOut,
  collabWsUrl,
  onChangeRole,
}: WorkbenchPageProps) {
  const { toasts, dismissToast } = useUndo();
  const {
    activeDomain,
    selectDomain,
    activePerspectiveId,
    selectPerspective,
    selectedContextId,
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
    subtasksDisplayMode,
    setSubtasksDisplayMode,
    composerFields,
    updateComposerFields,
    showClosed,
    setShowClosed,
    showArchived,
    setShowArchived,
    dimUnavailable,
    setDimUnavailable,
    toggleDimUnavailable,
    showDescriptions,
    setShowDescriptions,
    toggleShowDescriptions,
    selectedEntityId,
    setSelectedEntityId,
    selectedDocId,
    setSelectedDocId,
    detailMode,
    setDetailMode,
  } = useWorkbenchUrlState();

  const { modal, message } = AntdApp.useApp();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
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
  const [batchImportOpen, setBatchImportOpen] = useState(false);
  const [boardRevision, setBoardRevision] = useState(0);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(
    () => new Set(),
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset selection on mode switch
  useEffect(() => {
    setSelectedTaskIds(new Set());
  }, [viewMode, activeKind]);

  const {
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
  } = useWorkbenchViewOptionsState();

  const { trashOpen, handleSetTrashOpen } = useWorkbenchTrash();
  const [workflowsOpen, setWorkflowsOpen] = useState(false);
  const {
    activeAccentColor,
    handleSelectAccent,
    showTaskOperationTooltips,
    handleToggleShowTaskOperationTooltips,
    externalLinkRules,
    handleSaveExternalLinkRules,
  } = useWorkbenchPreferences(auth.role);

  useWorkbenchUrlSync({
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
  });

  const handleSelectDomain = useCallback(
    (d: SidebarDomainId) => {
      setErrorMsg(null);
      handleSetTrashOpen(false);
      setWorkflowsOpen(false);
      selectDomain(d);
    },
    [handleSetTrashOpen, selectDomain],
  );

  const handleSelectPerspective = useCallback(
    (p: string) => {
      setErrorMsg(null);
      handleSetTrashOpen(false);
      setWorkflowsOpen(false);
      selectPerspective(p);
    },
    [handleSetTrashOpen, selectPerspective],
  );

  const handleSelectContext = useCallback(
    (c: string | null) => {
      handleSetTrashOpen(false);
      setWorkflowsOpen(false);
      selectContext(c);
    },
    [handleSetTrashOpen, selectContext],
  );

  const handleOpenContextsOutliner = useCallback(() => {
    handleSetTrashOpen(false);
    setWorkflowsOpen(false);
    openContextsOutliner();
  }, [handleSetTrashOpen, openContextsOutliner]);

  const handleToggleSelectTask = useCallback((task: Task) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(task.id)) next.delete(task.id);
      else next.add(task.id);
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

  const extensibleLenses = useMemo(
    () =>
      (lensDefinitions as LensDefinition[])
        .filter((l) => l.groupKind === "extensible" && l.isEnabled)
        .map(buildWorkDomainFromLens),
    [lensDefinitions],
  );

  const activeDomainSpec = getWorkDomain(activeDomain, extensibleLenses);
  const activePerspective = findPerspective(
    activeDomain,
    activePerspectiveId,
    extensibleLenses,
  );
  const isPlaceholderPerspective = activePerspective?.status === "placeholder";

  const { data: currentParticipant } = useQuery({
    queryKey: ["current-participant", auth.role, auth.sub],
    queryFn: () =>
      client.getCurrentParticipant
        ? client.getCurrentParticipant(auth)
        : Promise.resolve(null),
    enabled: auth.role !== "studio_anon" && auth.actorId === null,
  });

  const effectiveAuth = useMemo<AuthSessionContext>(() => {
    if (auth.role === "studio_anon" || auth.actorId !== null) {
      return auth;
    }
    if (currentParticipant?.id) {
      return { ...auth, actorId: currentParticipant.id };
    }
    return auth;
  }, [auth, currentParticipant]);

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
    auth: effectiveAuth,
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

  useEffect(() => {
    if (
      auth.role !== "studio_anon" &&
      auth.actorId === null &&
      currentParticipant === null &&
      !isPending &&
      participants.length > 0
    ) {
      console.warn(
        `[WorkbenchPage] Current sub "${auth.sub ?? "null"}" has no matching active participant in database. actorId remains null.`,
      );
    }
  }, [
    auth.role,
    auth.actorId,
    auth.sub,
    currentParticipant,
    isPending,
    participants.length,
  ]);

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

  const bumpBoardRevision = useCallback(
    () => setBoardRevision((r) => r + 1),
    [],
  );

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
        payload.operation === "approve_review" ||
        payload.operation === "reject_review";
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
            onOk: () => rawExecuteTaskOperation(taskId, payload),
          });
          return Promise.resolve(undefined);
        }
      }
      return rawExecuteTaskOperation(taskId, payload);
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
    columnSizingRevision,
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

  const {
    allParentTaskIds,
    handleToggleCollapseTask,
    handleExpandSubtasks,
    handleCollapseSubtasks,
  } = useWorkbenchCollapseHelpers(
    taskTreeGroups,
    toggleCollapseTask,
    expandSubtasks,
    collapseSubtasks,
  );

  const {
    ancestorCandidates,
    childCandidates,
    handleCopyViewOptions: onCopyViewOptions,
    hasClipboardViewOptions,
  } = useWorkbenchSyncCandidates({
    selectedContextId,
    selectedContextBreadcrumbs,
    contextById,
    relationships,
    activeDomain,
    activePerspectiveId,
    viewMode,
    copyViewOptions,
  });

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
    onCopyViewOptions();
    message.success("View options copied to clipboard");
  }, [onCopyViewOptions, message]);

  const viewOptions = useMemo(
    () =>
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
            ],
    [activeKind],
  );

  const sidebarTreeSection: SidebarTreeSection | undefined = useMemo(() => {
    if (
      sidebarContextTree.length === 0 &&
      (activeDomain === "ontology" || activeKind !== "context")
    ) {
      return undefined;
    }
    return {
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
        if (target)
          updateEntityMutation.mutate({ entity: target, name: nextName });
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
        if (!ctx) return { menu: { items: [] } };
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
              if (key === "open") setSelectedEntityId(ctx.id);
              else if (key === "add-sub") {
                setCreateKindOverride("context");
                setCreateParentContextId(ctx.id);
                setCreateOpen(true);
              } else if (key === "rename") setRenamingContextId(ctx.id);
              else if (key === "archive") handleToggleArchive(ctx);
              else if (key === "delete") {
                modal.confirm({
                  title: `Delete context "${ctx.name}"?`,
                  okText: "Delete",
                  okButtonProps: { danger: true },
                  onOk: () => {
                    handleDeleteEntity(ctx);
                    if (selectedContextId === ctx.id) selectContext(null);
                  },
                });
              }
            },
          },
        };
      },
    };
  }, [
    sidebarContextTree,
    activeDomain,
    activeKind,
    selectedContextId,
    handleSelectContext,
    handleOpenContextsOutliner,
    handleMoveContext,
    renamingContextId,
    contextById,
    updateEntityMutation,
    handleCopyEntityLink,
    handleCopyEntityCode,
    handleOpenInNewTab,
    setSelectedEntityId,
    handleToggleArchive,
    modal,
    handleDeleteEntity,
    selectContext,
  ]);

  const resolvedSelectedEntity =
    selectedEntity ??
    (selectedEntityId ? (contextById.get(selectedEntityId) ?? null) : null);

  const {
    commandOpen,
    setCommandOpen,
    commandContexts,
    commandTasks,
    commandQuickActions,
  } = useWorkbenchCommandPalette(
    contextById,
    relationships,
    allTaskEntities,
    activeDomain,
    activeDomainSpec,
    handleSetTrashOpen,
    selectPerspective,
    selectedContextId,
    setActiveKind,
    setViewMode,
    handleOpenContextsOutliner,
    setCreateKindOverride,
    setCreateParentContextId,
    setCreateParentTask,
    setCreateOpen,
    setBatchImportOpen,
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
      if (!task.contextId) return null;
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

  const displayError = errorMsg ?? (queryError ? String(queryError) : null);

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
        onOpenTrash={() => {
          setWorkflowsOpen(false);
          handleSetTrashOpen(true);
        }}
        workflowsActive={workflowsOpen}
        onOpenWorkflows={() => {
          handleSetTrashOpen(false);
          setWorkflowsOpen(true);
        }}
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
          ...(isPlaceholderPerspective && !trashOpen && !workflowsOpen
            ? { alignItems: "center", justifyContent: "center" }
            : {}),
        }}
      >
        {workflowsOpen ? (
          <WorkflowsWorkspaceView
            auth={effectiveAuth}
            participants={participants}
            onBack={() => setWorkflowsOpen(false)}
          />
        ) : trashOpen ? (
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
                showDescriptions={showDescriptions}
                onToggleShowDescriptions={toggleShowDescriptions}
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
                onToggleSortDir={() =>
                  setSortDir((prev) => (prev === "asc" ? "desc" : "asc"))
                }
                monochromeBullets={monochromeBullets}
                onToggleMonochromeBullets={() =>
                  setMonochromeBullets((prev) => !prev)
                }
                statusGroupOrder={statusGroupOrder}
                onToggleStatusGroupOrder={() =>
                  setStatusGroupOrder((prev) =>
                    prev === "asc" ? "desc" : "asc",
                  )
                }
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
                columnOptions={
                  viewMode === "outliner" ? OUTLINER_COLUMN_OPTIONS : undefined
                }
                actionsColumnConfig={actionsColumnConfig}
                onChangeActionsColumnConfig={setActionsColumnConfig}
                statusColumnConfig={statusColumnConfig}
                onChangeStatusColumnConfig={setStatusColumnConfig}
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
                newMenuItems={[
                  {
                    key: "import",
                    label: "Import…",
                    icon: <UploadSimple size={14} />,
                    onClick: () => setBatchImportOpen(true),
                  },
                ]}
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
                showDescriptions={showDescriptions}
                showContextBadge={showContextBadge}
                showDependencyBadges={showDependencyBadges}
                showSubtaskBadge={showSubtaskBadge}
                monochromeBullets={monochromeBullets}
                onExpandAll={expandAll}
                onCollapseAll={() => collapseAll(allParentTaskIds)}
                visibleColumns={visibleColumns}
                enableColumnCustomization={activePresetId === "custom"}
                actionsColumnConfig={actionsColumnConfig}
                statusColumnConfig={statusColumnConfig}
                sizingResetRevision={columnSizingRevision}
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
                  if (contextLabel)
                    void message.success(`Moved to ${contextLabel}`);
                }}
                externalLinkRules={externalLinkRules}
                onSaveExternalLinkRules={handleSaveExternalLinkRules}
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
            if (!isDescendant) selectContext(docContextId);
          }
          setViewMode("pages");
          setSelectedDocId(docId);
          void queryClient.invalidateQueries({ queryKey: ["documents"] });
          void queryClient.invalidateQueries({ queryKey: ["relationships"] });
          void queryClient.invalidateQueries({ queryKey: ["entities"] });
        }}
        composerVisibleFields={composerFields}
        composerFieldOptions={QUICK_TASK_FIELD_REGISTRY}
        onChangeComposerFields={updateComposerFields}
        taskTypeOptions={TASK_FUNCTIONAL_CLASSES}
      />

      <WorkbenchModals
        client={client}
        auth={effectiveAuth}
        createOpen={createOpen}
        createKindOverride={createKindOverride}
        activeKind={activeKind}
        createParentTask={createParentTask}
        createParentContextId={createParentContextId}
        onCloseCreate={() => {
          setCreateOpen(false);
          setCreateKindOverride(null);
          setCreateParentContextId(null);
          setCreateParentTask(null);
        }}
        onCreatedEntity={async () => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["entities"] }),
            queryClient.invalidateQueries({ queryKey: ["relationships"] }),
          ]);
        }}
        batchImportOpen={batchImportOpen}
        onCloseBatchImport={() => setBatchImportOpen(false)}
        contexts={Array.from(contextById.values())}
        activeContextId={selectedContextId}
        onBatchImportSuccess={async () => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["entities"] }),
            queryClient.invalidateQueries({ queryKey: ["relationships"] }),
          ]);
        }}
        pasteModalOpen={pasteModalOpen}
        onClosePasteModal={() => setPasteModalOpen(false)}
        currentViewOptions={currentViewOptions}
        onApplyPasteOptions={(opts) => {
          pasteViewOptions(opts);
          message.success("View options pasted");
        }}
        pushModalOpen={pushModalOpen}
        onClosePushModal={() => setPushModalOpen(false)}
        childCandidates={childCandidates}
        viewConfigs={viewConfigs}
        onPushViewOptions={async (targetScopeKeys, syncColumnPreset) => {
          await pushViewOptionsToTargets(targetScopeKeys, syncColumnPreset);
          message.success(
            `Pushed view options to ${targetScopeKeys.length} child context(s)`,
          );
        }}
        pullModalOpen={pullModalOpen}
        onClosePullModal={() => setPullModalOpen(false)}
        ancestorCandidates={ancestorCandidates}
        onPullViewOptions={async (sourceScopeKey, syncColumnPreset) => {
          await pullViewOptionsFromTarget(sourceScopeKey, syncColumnPreset);
          message.success("Pulled view options from parent context");
        }}
      />

      {!trashOpen &&
        !workflowsOpen &&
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
