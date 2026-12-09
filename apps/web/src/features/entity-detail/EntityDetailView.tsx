import { useQuery } from "@tanstack/react-query";
import { Alert, App as AntdApp, Input } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import {
  type ExternalLinkRule,
  loadExternalLinkRules,
  resolveExternalLink,
  saveExternalLinkRules,
} from "../../domain/externalLinks";
import {
  canEditEntity,
  getAvailableTaskOperations,
  isTerminalTaskStatus,
  type TaskOperationDescriptor,
} from "../../domain/stateMachine";
import {
  buildMultiContextBreadcrumb,
  getEntityContextIds,
  getSubtreeForTask,
  getTaskBreadcrumbs,
  type MultiContextBreadcrumb,
} from "../../domain/taskTree";
import type {
  Context,
  Participant,
  ProvActivity,
  RealmEntity,
  Relationship,
  Task,
  TaskOperationPayload,
  TaskPriority,
} from "../../domain/types";
import { ExternalLinksControl } from "../../ui/ExternalLinksControl";
import type { InlineTaskDraft } from "../../ui/InlineTaskComposer";
import type { TaskActionDescriptor } from "../../ui/outliner/outlinerTypes";
import { TaskActionModal } from "../workbench/TaskActionModal";
import { EntityDetailHeader } from "./EntityDetailHeader";
import {
  DETAIL_MODE_STORAGE_KEY,
  type DetailContainerMode,
  EntityDetailShell,
  RIGHT_COLLAPSED_STORAGE_KEY,
  readStoredDetailMode,
  readStoredRightCollapsed,
} from "./EntityDetailShell";
import { EntityIdentityBar } from "./EntityIdentityBar";
import { EntityNotesSection } from "./EntityNotesSection";
import { EntityPropertyGrid } from "./EntityPropertyGrid";
import { EntityRelationsSection } from "./EntityRelationsSection";
import {
  EntityFloatingRail,
  EntityRightPanelContent,
  type RightPanelTab,
} from "./EntityRightRail";
import { EntitySubtasksSection } from "./EntitySubtasksSection";
import {
  buildMoreMenuItems,
  buildPriorityMenuItems,
  buildStatusMenuItems,
} from "./entityDetailMenus";
import { useEntityDetailMutations } from "./useEntityDetailMutations";

export type { DetailContainerMode };
export { readStoredDetailMode };

export interface EntityDetailViewProps {
  entity: RealmEntity | null;
  client: RealmDataClient;
  auth: AuthSessionContext;
  allTasks?: readonly Task[];
  relationships?: readonly Relationship[];
  containerMode?: DetailContainerMode;
  onContainerModeChange?: (mode: DetailContainerMode) => void;
  onClose: () => void;
  onUpdated: (updated: RealmEntity) => void;
  onSelectEntityId?: (id: string) => void;
  onSelectContext?: (contextId: string) => void;
  onFocusTask?: (taskId: string) => void;
  onCopyLink?: (entity: RealmEntity) => void;
  onCopyMarkdownLink?: (entity: RealmEntity) => void;
  onCopyCode?: (entity: RealmEntity) => void;
  onOpenInNewTab?: (entity: RealmEntity) => void;
  onOpenInDrawer?: (task: Task) => void;
  onToggleArchive?: (entity: RealmEntity) => Promise<void> | void;
  onDeleteEntity?: (entity: RealmEntity) => Promise<void> | void;
  onRenameTask?: (task: Task, nextName: string) => Promise<void> | void;
  onCreateSubtask?: (
    parentTask: Task,
    title: string,
    draft?: InlineTaskDraft,
  ) => Promise<void> | void;
  composerVisibleFields?: readonly string[];
  composerFieldOptions?: ReadonlyArray<{ key: string; label: string }>;
  onChangeComposerFields?: (keys: string[]) => void;
  taskTypeOptions?: readonly string[] | undefined;
  defaultContextId?: string | null | undefined;
  contextOptions?: ReadonlyArray<{ id: string; label: string }> | undefined;
  onTransitionTaskStatus?: (
    task: Task,
    toStatus: string,
  ) => Promise<void> | void;
  onChangeTaskPriority?: (task: Task, priority: string) => Promise<void> | void;
  onMoveTask?: (
    taskId: string,
    newParentTaskId: string | null,
    sortOrder: number,
  ) => Promise<void> | void;
  dimFinalized?: boolean | undefined;
  ownerDisplayMode?: ("avatar_only" | "avatar_name") | undefined;
  showActionTooltips?: boolean | undefined;
  onRelationshipsChanged?: () => void;
  onNavigateToDocument?: (docId: string, docContextId?: string | null) => void;
}

export function EntityDetailView({
  entity,
  client,
  auth,
  allTasks = [],
  relationships = [],
  containerMode: controlledContainerMode,
  onContainerModeChange,
  onClose,
  onUpdated,
  onSelectEntityId,
  onSelectContext,
  onFocusTask,
  onCopyLink,
  onCopyMarkdownLink,
  onCopyCode,
  onOpenInNewTab,
  onOpenInDrawer,
  onToggleArchive,
  onDeleteEntity,
  onRenameTask,
  onCreateSubtask,
  composerVisibleFields = ["dates", "priority"],
  composerFieldOptions = [
    { key: "dates", label: "Dates" },
    { key: "priority", label: "Priority" },
    { key: "context", label: "Context" },
    { key: "taskType", label: "Task Type" },
    { key: "taskKind", label: "Task Kind" },
  ],
  onChangeComposerFields,
  taskTypeOptions,
  defaultContextId,
  contextOptions,
  onTransitionTaskStatus,
  onChangeTaskPriority,
  onMoveTask,
  dimFinalized,
  ownerDisplayMode,
  showActionTooltips,
  onRelationshipsChanged,
  onNavigateToDocument,
}: EntityDetailViewProps) {
  const { modal, message } = AntdApp.useApp();
  const [internalContainerMode, setInternalContainerMode] =
    useState<DetailContainerMode>(() => readStoredDetailMode());
  const containerMode = controlledContainerMode ?? internalContainerMode;
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(() =>
    readStoredRightCollapsed(),
  );
  const [rightTab, setRightTab] = useState<RightPanelTab>("activity");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [externalLinkRules, setExternalLinkRules] = useState<
    ExternalLinkRule[]
  >(() => loadExternalLinkRules());

  useEffect(() => {
    setName(entity?.name ?? "");
    setDescription(entity?.description ?? "");
    setErrorMsg(null);
  }, [entity?.name, entity?.description]);

  const taskSubtree = useMemo(() => {
    if (entity?.entityKind !== "task") {
      return null;
    }
    return getSubtreeForTask(entity.id, allTasks, relationships);
  }, [entity, allTasks, relationships]);

  const parentBreadcrumbs = useMemo(() => {
    if (entity?.entityKind !== "task") {
      return [];
    }
    const chain = getTaskBreadcrumbs(entity.id, allTasks, relationships);
    return chain.length > 1 ? chain.slice(0, -1) : [];
  }, [entity, allTasks, relationships]);

  const { data: contextEntitiesRaw = [] } = useQuery<RealmEntity[]>({
    queryKey: ["entities", "context", auth.role, auth.sub],
    queryFn: () => client.listEntities("context", auth),
    enabled: Boolean(entity),
  });

  const allContexts = useMemo<Context[]>(
    () =>
      contextEntitiesRaw.filter(
        (e): e is Context => e.entityKind === "context" && !e.deletedAt,
      ),
    [contextEntitiesRaw],
  );

  const attachedContextIds = useMemo(() => {
    if (!entity) return [];
    if (entity.entityKind === "task" || entity.entityKind === "asset") {
      return getEntityContextIds(entity, relationships);
    }
    return [];
  }, [entity, relationships]);

  const contextBreadcrumb = useMemo<MultiContextBreadcrumb>(() => {
    if (!entity) {
      return {
        singleChain: [],
        lca: null,
        hasHiddenIntermediate: false,
        peers: [],
      };
    }
    if (entity.entityKind === "task" || entity.entityKind === "asset") {
      if (attachedContextIds.length > 0) {
        return buildMultiContextBreadcrumb(
          attachedContextIds,
          allContexts,
          relationships,
        );
      }
      if (entity.entityKind === "task") {
        for (let i = parentBreadcrumbs.length - 1; i >= 0; i -= 1) {
          const ancestor = parentBreadcrumbs[i];
          if (ancestor) {
            const ancestorCids = getEntityContextIds(ancestor, relationships);
            if (ancestorCids.length > 0) {
              return buildMultiContextBreadcrumb(
                ancestorCids,
                allContexts,
                relationships,
              );
            }
          }
        }
      }
      return {
        singleChain: [],
        lca: null,
        hasHiddenIntermediate: false,
        peers: [],
      };
    }
    if (entity.entityKind === "context") {
      const parentCid =
        entity.parentContextId ??
        relationships.find(
          (r) => r.relationshipType === "PART_OF" && r.sourceId === entity.id,
        )?.targetId ??
        null;
      if (parentCid) {
        return buildMultiContextBreadcrumb(
          [parentCid],
          allContexts,
          relationships,
        );
      }
    }
    return {
      singleChain: [],
      lca: null,
      hasHiddenIntermediate: false,
      peers: [],
    };
  }, [
    entity,
    attachedContextIds,
    allContexts,
    relationships,
    parentBreadcrumbs,
  ]);

  const contextBreadcrumbs = useMemo(() => {
    if (contextBreadcrumb.singleChain.length > 0) {
      return contextBreadcrumb.singleChain;
    }
    if (contextBreadcrumb.peers.length > 0) {
      return contextBreadcrumb.peers[0]?.fullChain ?? [];
    }
    return [];
  }, [contextBreadcrumb]);

  const taskById = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of allTasks) {
      map.set(t.id, t);
    }
    return map;
  }, [allTasks]);

  const entityRelationships = useMemo(() => {
    if (!entity) {
      return [];
    }
    return relationships.filter(
      (r) => r.sourceId === entity.id || r.targetId === entity.id,
    );
  }, [entity, relationships]);

  const { waitingOnTasks, blockingTasks } = useMemo(() => {
    if (entity?.entityKind !== "task") {
      return { waitingOnTasks: [] as Task[], blockingTasks: [] as Task[] };
    }
    const waitingOn: Task[] = [];
    const blocking: Task[] = [];
    for (const rel of relationships) {
      if (rel.relationshipType !== "DEPENDS_ON") {
        continue;
      }
      if (rel.sourceId === entity.id) {
        const target = taskById.get(rel.targetId);
        if (
          target &&
          target.status !== "completed" &&
          target.status !== "obsolete"
        ) {
          waitingOn.push(target);
        }
      }
      if (
        entity.status !== "completed" &&
        entity.status !== "obsolete" &&
        rel.targetId === entity.id
      ) {
        const source = taskById.get(rel.sourceId);
        if (source && !isTerminalTaskStatus(source.status)) {
          blocking.push(source);
        }
      }
    }
    return { waitingOnTasks: waitingOn, blockingTasks: blocking };
  }, [entity, relationships, taskById]);

  const { data: provActivities = [] } = useQuery<ProvActivity[]>({
    queryKey: ["prov", entity?.id ?? "none", auth.role, auth.sub],
    queryFn: () =>
      entity ? client.listProvActivities(entity.id, auth) : Promise.resolve([]),
    enabled: Boolean(entity),
  });

  const { data: participants = [] } = useQuery<Participant[]>({
    queryKey: ["participants", auth.role, auth.sub],
    queryFn: async () => {
      const list = await client.listEntities("participant", auth);
      return list.filter(
        (e): e is Participant => e.entityKind === "participant",
      );
    },
  });

  const [actionModalState, setActionModalState] = useState<{
    task: Task;
    action: TaskOperationDescriptor;
  } | null>(null);

  const editable = entity
    ? canEditEntity({
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        entity,
      })
    : false;

  const {
    runEntityUpdate,
    handleAutoSaveName,
    handleAutoSaveDescription,
    handleTransition,
    handlePriorityChange,
    handleTaskTypeChange,
    handleTaskKindChange,
    handleScheduleChange,
  } = useEntityDetailMutations({
    entity,
    client,
    auth,
    editable,
    name,
    description,
    setName,
    setSaving,
    setErrorMsg,
    onUpdated,
  });

  const currentTaskActions: readonly TaskActionDescriptor[] = useMemo(() => {
    if (!entity || entity.entityKind !== "task") return [];
    return getAvailableTaskOperations({
      task: entity,
      role: auth.role,
      sub: auth.sub,
      actorId: auth.actorId,
      relationships,
    });
  }, [entity, auth, relationships]);

  const handleTaskAction = useCallback(
    async (task: Task, actionKey: string) => {
      const ops = getAvailableTaskOperations({
        task,
        role: auth.role,
        sub: auth.sub,
        actorId: auth.actorId,
        relationships,
      });
      const desc = ops.find((o) => o.key === actionKey);
      if (!desc || desc.disabled) return;

      if (desc.requiresInput) {
        setActionModalState({ task, action: desc });
        return;
      }

      let payload: TaskOperationPayload | null = null;
      switch (desc.operation) {
        case "activate":
          payload = { operation: "activate" };
          break;
        case "claim":
          payload = { operation: "claim" };
          break;
        case "start":
          payload = { operation: "start" };
          break;
        case "stop":
          payload = { operation: "stop" };
          break;
        case "release":
          payload = { operation: "release" };
          break;
        case "suspend":
          payload = { operation: "suspend", until: null };
          break;
        case "resume":
          payload = { operation: "resume" };
          break;
        case "complete":
          payload = { operation: "complete" };
          break;
        case "complete_review":
          payload = { operation: "complete_review", decision: "approved" };
          break;
        default:
          break;
      }

      if (!payload) return;

      try {
        if (entity && task.id === entity.id) {
          await runEntityUpdate(() =>
            client.executeTaskOperation(
              task.id,
              payload as TaskOperationPayload,
              auth,
            ),
          );
        } else {
          const updated = await client.executeTaskOperation(
            task.id,
            payload,
            auth,
          );
          if (onTransitionTaskStatus) {
            await onTransitionTaskStatus(task, updated.status);
          }
        }
        message.success(`Task ${desc.label} executed`);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Failed to execute task operation",
        );
      }
    },
    [
      auth,
      client,
      entity,
      message,
      onTransitionTaskStatus,
      relationships,
      runEntityUpdate,
    ],
  );

  const handleExecuteModalAction = useCallback(
    async (taskId: string, payload: TaskOperationPayload) => {
      try {
        if (entity && taskId === entity.id) {
          await runEntityUpdate(() =>
            client.executeTaskOperation(taskId, payload, auth),
          );
        } else {
          const targetTask = allTasks.find((t) => t.id === taskId);
          const updated = await client.executeTaskOperation(
            taskId,
            payload,
            auth,
          );
          if (targetTask && onTransitionTaskStatus) {
            await onTransitionTaskStatus(targetTask, updated.status);
          }
        }
        message.success("Task action completed");
        setActionModalState(null);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Failed to execute task operation",
        );
      }
    },
    [
      allTasks,
      auth,
      client,
      entity,
      message,
      onTransitionTaskStatus,
      runEntityUpdate,
    ],
  );

  const handleToggleContext = useCallback(
    async (contextId: string, attach: boolean) => {
      if (
        !entity ||
        (entity.entityKind !== "task" && entity.entityKind !== "asset")
      ) {
        return;
      }

      if (attach) {
        if (attachedContextIds.includes(contextId)) {
          return;
        }
        if (!entity.contextId) {
          await runEntityUpdate(() =>
            client.updateEntity(
              {
                id: entity.id,
                entityKind: entity.entityKind,
                contextId,
              },
              auth,
            ),
          );
        } else {
          await client.linkEntities(entity.id, contextId, "IN_CONTEXT", auth);
          onRelationshipsChanged?.();
        }
      } else {
        const matchingRel = relationships.find(
          (r) =>
            r.relationshipType === "IN_CONTEXT" &&
            r.sourceId === entity.id &&
            r.targetId === contextId,
        );

        if (matchingRel && entity.contextId !== contextId) {
          await client.unlinkEntities(matchingRel.id, auth);
          onRelationshipsChanged?.();
        } else if (entity.contextId === contextId) {
          const otherInContextRels = relationships.filter(
            (r) =>
              r.relationshipType === "IN_CONTEXT" &&
              r.sourceId === entity.id &&
              r.targetId !== contextId,
          );
          const duplicateMatchingRels = relationships.filter(
            (r) =>
              r.relationshipType === "IN_CONTEXT" &&
              r.sourceId === entity.id &&
              r.targetId === contextId,
          );

          const promoted = otherInContextRels[0];
          if (promoted) {
            await runEntityUpdate(() =>
              client.updateEntity(
                {
                  id: entity.id,
                  entityKind: entity.entityKind,
                  contextId: promoted.targetId,
                },
                auth,
              ),
            );
            await client.unlinkEntities(promoted.id, auth);
            for (const dup of duplicateMatchingRels) {
              await client.unlinkEntities(dup.id, auth);
            }
            onRelationshipsChanged?.();
          } else {
            await runEntityUpdate(() =>
              client.updateEntity(
                {
                  id: entity.id,
                  entityKind: entity.entityKind,
                  contextId: null,
                },
                auth,
              ),
            );
            for (const dup of duplicateMatchingRels) {
              await client.unlinkEntities(dup.id, auth);
            }
            onRelationshipsChanged?.();
          }
        }
      }
    },
    [
      entity,
      attachedContextIds,
      relationships,
      runEntityUpdate,
      client,
      auth,
      onRelationshipsChanged,
    ],
  );

  if (!entity) {
    return null;
  }

  const toggleContainerMode = () => {
    const next: DetailContainerMode =
      containerMode === "modal" ? "drawer" : "modal";
    if (onContainerModeChange) {
      onContainerModeChange(next);
    } else {
      setInternalContainerMode(next);
    }
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(DETAIL_MODE_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
    }
  };

  const toggleRightCollapsed = () => {
    setRightCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            RIGHT_COLLAPSED_STORAGE_KEY,
            String(next),
          );
        } catch {
          // ignore storage errors
        }
      }
      return next;
    });
  };

  const handleCopyId = () => {
    if (onCopyCode) {
      onCopyCode(entity);
      return;
    }
    if (typeof window !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(entity.code);
    }
    void message.success("ID copied");
  };

  const handlePopOutNewTab = () => {
    if (onOpenInNewTab) {
      onOpenInNewTab(entity);
      return;
    }
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("kind", entity.entityKind);
      url.searchParams.set("detail", entity.id);
      window.open(url.toString(), "_blank", "noopener,noreferrer");
    }
  };

  const statusMenuItems = buildStatusMenuItems({
    entity,
    auth,
    onTransition: (status) => {
      void handleTransition(status);
    },
  });

  const priorityMenuItems = buildPriorityMenuItems({
    entity,
    onPriorityChange: (priority) => {
      void handlePriorityChange(priority as TaskPriority);
    },
  });

  const moreMenuItems = buildMoreMenuItems({
    entity,
    editable,
    ...(onCopyLink ? { onCopyLink } : {}),
    onCopyId: handleCopyId,
    onPopOutNewTab: handlePopOutNewTab,
    ...(onCopyMarkdownLink ? { onCopyMarkdownLink } : {}),
    ...(onFocusTask ? { onFocusTask } : {}),
    onClose,
    onToggleArchive: () =>
      void runEntityUpdate(() =>
        client.setEntityArchived(entity.id, !entity.archivedAt, auth),
      ),
    ...(onDeleteEntity
      ? {
          onConfirmDelete: () => {
            if (entity.entityKind === "context") {
              modal.confirm({
                title: "Delete this context?",
                content: `"${entity.name}" and any nested items will be removed.`,
                okText: "Delete",
                okButtonProps: { danger: true },
                cancelText: "Cancel",
                onOk: () => onDeleteEntity(entity),
              });
            } else {
              onDeleteEntity(entity);
            }
          },
        }
      : {}),
  });

  const subtaskGroups =
    entity.entityKind === "task" && taskSubtree?.subRows
      ? [
          {
            key: "subtasks",
            label: "Subtasks",
            nodes: taskSubtree.subRows,
          },
        ]
      : [];

  const headerTitle = (
    <EntityDetailHeader
      entity={entity}
      editable={editable}
      contextBreadcrumb={contextBreadcrumb}
      contextBreadcrumbs={contextBreadcrumbs}
      attachedContextIds={attachedContextIds}
      allContexts={allContexts}
      parentBreadcrumbs={parentBreadcrumbs}
      allTasks={allTasks}
      relationships={relationships}
      moreMenuItems={moreMenuItems}
      containerMode={containerMode}
      onToggleContainerMode={toggleContainerMode}
      {...(onSelectEntityId ? { onSelectEntityId } : {})}
      {...(onSelectContext ? { onSelectContext } : {})}
      onToggleContext={handleToggleContext}
      onChangeContext={(nextContextId) =>
        runEntityUpdate(() =>
          client.updateEntity(
            {
              id: entity.id,
              entityKind: entity.entityKind,
              contextId: nextContextId,
            },
            auth,
          ),
        )
      }
      {...(onMoveTask ? { onMoveTask } : {})}
      {...(onFocusTask ? { onFocusTask } : {})}
      onPopOutNewTab={handlePopOutNewTab}
      onClose={onClose}
    />
  );

  const leftWorkspace = (
    <div
      style={
        containerMode === "modal"
          ? {
              height: "100%",
              overflowY: "auto",
              padding: "20px 28px",
              display: "flex",
              alignItems: "flex-start",
              gap: 12,
              backgroundColor: "#111111",
            }
          : { minWidth: 0 }
      }
    >
      <div
        style={{
          flex: 1,
          minWidth: 0,
          maxWidth: 1020,
          width: "100%",
          margin: "0 auto",
          padding: "8px 32px 24px",
        }}
      >
        {errorMsg && (
          <Alert
            type="error"
            showIcon
            title={errorMsg}
            style={{ marginBottom: 16 }}
          />
        )}

        <EntityIdentityBar
          entity={entity}
          editable={editable}
          externalLinkRules={externalLinkRules}
          onChangeTaskKind={handleTaskKindChange}
          onChangeTaskType={handleTaskTypeChange}
          {...(entity.entityKind === "task"
            ? {
                onToggleSkipable: (next: boolean) =>
                  runEntityUpdate(() =>
                    client.updateEntity(
                      { id: entity.id, entityKind: "task", isSkipable: next },
                      auth,
                    ),
                  ),
              }
            : {})}
          onCopyId={handleCopyId}
          onSaveExternalLinks={(nextLinks) =>
            runEntityUpdate(() =>
              client.setEntityExternalLinks(entity.id, nextLinks, auth),
            )
          }
          onSaveExternalLinkRules={(nextRules) => {
            setExternalLinkRules(nextRules);
            saveExternalLinkRules(nextRules);
          }}
          onNotifySuccess={(msg) => void message.success(msg)}
        />

        <Input
          aria-label="Entity name"
          variant="borderless"
          value={name}
          disabled={!editable || saving}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void handleAutoSaveName()}
          onPressEnter={() => void handleAutoSaveName()}
          style={{
            fontSize: "var(--fs-title)",
            fontWeight: 700,
            color: "var(--text-1)",
            padding: "2px 0",
            marginBottom: 10,
          }}
        />

        <EntityPropertyGrid
          entity={entity}
          editable={editable}
          saving={saving}
          statusMenuItems={statusMenuItems}
          priorityMenuItems={priorityMenuItems}
          waitingOnTasks={waitingOnTasks}
          blockingTasks={blockingTasks}
          onScheduleChange={handleScheduleChange}
          {...(entity.entityKind === "task"
            ? {
                taskActions: currentTaskActions,
                onTaskActionSelect: (key: string) => {
                  void handleTaskAction(entity as Task, key);
                },
              }
            : {})}
          {...(onSelectEntityId ? { onSelectEntityId } : {})}
        />

        <div style={{ marginBottom: 14 }}>
          <Input.TextArea
            aria-label="Entity description"
            variant="borderless"
            autoSize={{ minRows: 2, maxRows: 8 }}
            value={description}
            placeholder="Add description..."
            disabled={!editable || saving}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => void handleAutoSaveDescription()}
            style={{
              fontSize: "var(--fs-body)",
              color: "var(--text-body)",
              padding: "4px 0",
            }}
          />
        </div>

        <div
          style={{
            borderTop: "1px solid rgba(255, 255, 255, 0.08)",
            paddingTop: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            {entity.entityKind === "task" && (
              <EntitySubtasksSection
                entity={entity}
                auth={auth}
                relationships={relationships}
                subtaskGroups={subtaskGroups}
                totalDescendants={taskSubtree?.totalDescendants ?? 0}
                composerVisibleFields={composerVisibleFields}
                composerFieldOptions={composerFieldOptions}
                dimFinalized={dimFinalized}
                ownerDisplayMode={ownerDisplayMode}
                showActionTooltips={showActionTooltips}
                defaultContextId={
                  defaultContextId ??
                  (entity.entityKind === "task" ? entity.contextId : null)
                }
                contextOptions={contextOptions}
                getTaskActions={(t) =>
                  getAvailableTaskOperations({
                    task: t,
                    role: auth.role,
                    sub: auth.sub,
                    actorId: auth.actorId,
                    relationships,
                  })
                }
                onTaskAction={handleTaskAction}
                {...(onChangeComposerFields ? { onChangeComposerFields } : {})}
                {...(taskTypeOptions ? { taskTypeOptions } : {})}
                {...(onSelectEntityId ? { onSelectEntityId } : {})}
                {...(onFocusTask ? { onFocusTask } : {})}
                onClose={onClose}
                {...(onCopyLink ? { onCopyLink } : {})}
                {...(onCopyMarkdownLink ? { onCopyMarkdownLink } : {})}
                {...(onCopyCode ? { onCopyCode } : {})}
                {...(onOpenInNewTab ? { onOpenInNewTab } : {})}
                {...(onOpenInDrawer ? { onOpenInDrawer } : {})}
                {...(onToggleArchive ? { onToggleArchive } : {})}
                {...(onDeleteEntity ? { onDeleteEntity } : {})}
                {...(onRenameTask ? { onRenameTask } : {})}
                {...(onCreateSubtask ? { onCreateSubtask } : {})}
                {...(onTransitionTaskStatus ? { onTransitionTaskStatus } : {})}
                {...(onChangeTaskPriority ? { onChangeTaskPriority } : {})}
                {...(onMoveTask ? { onMoveTask } : {})}
              />
            )}

            <EntityRelationsSection
              entity={entity}
              client={client}
              auth={auth}
              editable={editable}
              allTasks={allTasks}
              relationships={relationships}
              {...(onSelectEntityId ? { onSelectEntityId } : {})}
              {...(onRelationshipsChanged ? { onRelationshipsChanged } : {})}
              onError={setErrorMsg}
            />

            <EntityNotesSection
              entityId={entity.id}
              notes={entity.notes ?? ""}
              editable={editable}
              onSaveNotes={async (nextNotes) => {
                const updated = await client.setEntityNotes(
                  entity.id,
                  nextNotes,
                  auth,
                );
                onUpdated(updated);
              }}
              onPromoteToPage={
                onNavigateToDocument
                  ? async () => {
                      try {
                        const doc = await client.promoteEntityNotesToDocument(
                          entity.id,
                          auth,
                        );
                        onNavigateToDocument(doc.id, doc.contextId ?? null);
                      } catch (err) {
                        setErrorMsg(
                          err instanceof Error
                            ? err.message
                            : "Failed to promote notes to page",
                        );
                      }
                    }
                  : undefined
              }
            />

            {editable &&
              !(entity.externalLinks ?? []).some(
                (l) => resolveExternalLink(l, externalLinkRules) !== null,
              ) && (
                <ExternalLinksControl
                  variant="add-row"
                  rawLinks={entity.externalLinks ?? []}
                  resolvedLinks={[]}
                  rules={externalLinkRules}
                  editable={editable}
                  onSaveLinks={(nextLinks) =>
                    runEntityUpdate(() =>
                      client.setEntityExternalLinks(entity.id, nextLinks, auth),
                    )
                  }
                  onSaveRules={(nextRules) => {
                    setExternalLinkRules(nextRules);
                    saveExternalLinkRules(nextRules);
                  }}
                />
              )}
          </div>
        </div>
      </div>
      {containerMode === "modal" && (
        <EntityFloatingRail
          rightCollapsed={rightCollapsed}
          rightTab={rightTab}
          onToggleRightCollapsed={toggleRightCollapsed}
          onSelectRightTab={setRightTab}
        />
      )}
    </div>
  );

  return (
    <>
      <EntityDetailShell
        containerMode={containerMode}
        rightCollapsed={rightCollapsed}
        rightTab={rightTab}
        onSelectRightTab={setRightTab}
        headerTitle={headerTitle}
        leftWorkspace={leftWorkspace}
        rightPanelContent={
          <EntityRightPanelContent
            entity={entity}
            rightTab={rightTab}
            provActivities={provActivities}
            entityRelationships={entityRelationships}
            taskById={taskById}
            {...(onSelectEntityId ? { onSelectEntityId } : {})}
          />
        }
        onClose={onClose}
      />
      {actionModalState && (
        <TaskActionModal
          task={actionModalState.task}
          actionDescriptor={actionModalState.action}
          open={Boolean(actionModalState)}
          participants={participants}
          onCancel={() => setActionModalState(null)}
          onSubmit={(payload) =>
            handleExecuteModalAction(actionModalState.task.id, payload)
          }
        />
      )}
    </>
  );
}
