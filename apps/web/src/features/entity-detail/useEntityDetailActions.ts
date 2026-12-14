import type { App as AntdApp } from "antd";
import { useCallback, useMemo, useState } from "react";

type ModalHookAPI = ReturnType<typeof AntdApp.useApp>["modal"];

import type { WorkflowTaskBinding } from "../../domain/bpmn/types";
import { getWorkflowTaskBindingByRealmTaskId } from "../../domain/bpmn/workflowClient";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import {
  evaluateAvailableTaskOperations,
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
  RealmEntity,
  Relationship,
  Task,
  TaskOperationPayload,
  TaskPriority,
} from "../../domain/types";
import type { InlineTaskDraft } from "../../ui/InlineTaskComposer";
import { useTaskTransitionRules } from "../workbench/useTaskTransitionRules";
import {
  DETAIL_MODE_STORAGE_KEY,
  type DetailContainerMode,
  RIGHT_COLLAPSED_STORAGE_KEY,
  readStoredDetailMode,
  readStoredRightCollapsed,
} from "./EntityDetailShell";
import type { RightPanelTab } from "./EntityRightRail";
import {
  buildMoreMenuItems,
  buildPriorityMenuItems,
  buildStatusMenuItems,
} from "./entityDetailMenus";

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
  onChangeTaskPriority?:
    | ((task: Task, priority: TaskPriority) => Promise<void> | void)
    | undefined;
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

export interface UseEntityDetailActionsParams {
  entityId?: string | undefined;
  auth: AuthSessionContext;
  client: RealmDataClient;
  relationships: readonly Relationship[];
  allTasks: readonly Task[];
  runEntityUpdate: (action: () => Promise<RealmEntity>) => Promise<void>;
  onTransitionTaskStatus?:
    | ((task: Task, toStatus: string) => Promise<void> | void)
    | undefined;
  setErrorMsg: (msg: string | null) => void;
  message: {
    success: (msg: string) => void;
    error: (msg: string) => void;
  };
}

export function useEntityDetailActions({
  entityId,
  auth,
  client,
  relationships,
  allTasks,
  runEntityUpdate,
  onTransitionTaskStatus,
  setErrorMsg,
  message,
}: UseEntityDetailActionsParams) {
  const transitionRules = useTaskTransitionRules(client, auth);

  const [actionModalState, setActionModalState] = useState<{
    task: Task;
    action: TaskOperationDescriptor;
  } | null>(null);

  const [workflowCompleteState, setWorkflowCompleteState] = useState<{
    task: Task;
    binding: WorkflowTaskBinding;
  } | null>(null);

  const handleTaskAction = useCallback(
    async (task: Task, actionKey: string) => {
      const ops = evaluateAvailableTaskOperations(transitionRules, {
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

      if (desc.operation === "complete") {
        let binding: WorkflowTaskBinding | null = null;
        try {
          binding = await getWorkflowTaskBindingByRealmTaskId(task.id, auth);
        } catch {
          binding = null;
        }
        if (binding && binding.bindingStatus === "active") {
          setWorkflowCompleteState({ task, binding });
          return;
        }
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
          payload = { operation: "suspend" };
          break;
        case "resume":
          payload = { operation: "resume" };
          break;
        case "complete":
          payload = { operation: "complete" };
          break;
        case "approve_review":
          payload = { operation: "approve_review" };
          break;
        default:
          break;
      }

      if (!payload) return;

      try {
        if (entityId && task.id === entityId) {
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
      entityId,
      message,
      onTransitionTaskStatus,
      relationships,
      runEntityUpdate,
      setErrorMsg,
      transitionRules,
    ],
  );

  const handleExecuteModalAction = useCallback(
    async (taskId: string, payload: TaskOperationPayload) => {
      try {
        if (entityId && taskId === entityId) {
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
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Failed to execute task action",
        );
      } finally {
        setActionModalState(null);
      }
    },
    [
      allTasks,
      auth,
      client,
      entityId,
      message,
      onTransitionTaskStatus,
      runEntityUpdate,
      setErrorMsg,
    ],
  );

  const handleWorkflowCompleteSubmit = useCallback(
    async (outputData: Record<string, unknown>) => {
      if (!workflowCompleteState) return;
      const { task } = workflowCompleteState;
      const payload: TaskOperationPayload = {
        operation: "complete",
        outputData,
      };
      try {
        if (entityId && task.id === entityId) {
          await runEntityUpdate(() =>
            client.executeTaskOperation(task.id, payload, auth),
          );
        } else {
          const targetTask = allTasks.find((t) => t.id === task.id) ?? task;
          const updated = await client.executeTaskOperation(
            task.id,
            payload,
            auth,
          );
          if (onTransitionTaskStatus) {
            await onTransitionTaskStatus(targetTask, updated.status);
          }
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Failed to execute task operation",
        );
        throw err;
      }
    },
    [
      allTasks,
      auth,
      client,
      entityId,
      onTransitionTaskStatus,
      runEntityUpdate,
      setErrorMsg,
      workflowCompleteState,
    ],
  );

  return {
    actionModalState,
    setActionModalState,
    workflowCompleteState,
    setWorkflowCompleteState,
    handleTaskAction,
    handleExecuteModalAction,
    handleWorkflowCompleteSubmit,
  };
}

export function useEntityDetailBreadcrumbs({
  entity,
  allTasks,
  relationships,
  allContexts,
}: {
  entity: RealmEntity | null;
  allTasks: readonly Task[];
  relationships: readonly Relationship[];
  allContexts: readonly Context[];
}) {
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

  return {
    taskSubtree,
    parentBreadcrumbs,
    attachedContextIds,
    contextBreadcrumb,
    contextBreadcrumbs,
  };
}

export function useEntityDetailDependencies({
  entity,
  relationships,
  taskById,
}: {
  entity: RealmEntity | null;
  relationships: readonly Relationship[];
  taskById: Map<string, Task>;
}) {
  return useMemo(() => {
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
}

export function useEntityDetailContextToggle({
  entity,
  attachedContextIds,
  relationships,
  client,
  auth,
  runEntityUpdate,
  onRelationshipsChanged,
}: {
  entity: RealmEntity | null;
  attachedContextIds: readonly string[];
  relationships: readonly Relationship[];
  client: RealmDataClient;
  auth: AuthSessionContext;
  runEntityUpdate: (action: () => Promise<RealmEntity>) => Promise<void>;
  onRelationshipsChanged?: (() => void) | undefined;
}) {
  return useCallback(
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
}

export function useEntityDetailLayout({
  entity,
  editable,
  auth,
  controlledContainerMode,
  onContainerModeChange,
  onCopyCode,
  onOpenInNewTab,
  onCopyLink,
  onCopyMarkdownLink,
  onFocusTask,
  onClose,
  onDeleteEntity,
  client,
  runEntityUpdate,
  handleTransition,
  handlePriorityChange,
  modal,
  message,
}: {
  entity: RealmEntity | null;
  editable: boolean;
  auth: AuthSessionContext;
  controlledContainerMode?: DetailContainerMode | undefined;
  onContainerModeChange?: ((mode: DetailContainerMode) => void) | undefined;
  onCopyCode?: ((entity: RealmEntity) => void) | undefined;
  onOpenInNewTab?: ((entity: RealmEntity) => void) | undefined;
  onCopyLink?: ((entity: RealmEntity) => void) | undefined;
  onCopyMarkdownLink?: ((entity: RealmEntity) => void) | undefined;
  onFocusTask?: ((taskId: string) => void) | undefined;
  onClose: () => void;
  onDeleteEntity?: ((entity: RealmEntity) => Promise<void> | void) | undefined;
  client: RealmDataClient;
  runEntityUpdate: (action: () => Promise<RealmEntity>) => Promise<void>;
  handleTransition: (status: string) => Promise<unknown>;
  handlePriorityChange: (priority: TaskPriority) => Promise<unknown>;
  modal: ModalHookAPI;
  message: {
    success: (msg: string) => void;
    error: (msg: string) => void;
  };
}) {
  const [internalContainerMode, setInternalContainerMode] =
    useState<DetailContainerMode>(() => readStoredDetailMode());
  const containerMode = controlledContainerMode ?? internalContainerMode;
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(() =>
    readStoredRightCollapsed(),
  );
  const [rightTab, setRightTab] = useState<RightPanelTab>("activity");

  const toggleContainerMode = useCallback(() => {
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
  }, [containerMode, onContainerModeChange]);

  const toggleRightCollapsed = useCallback(() => {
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
  }, []);

  const handleCopyId = useCallback(() => {
    if (!entity) return;
    if (onCopyCode) {
      onCopyCode(entity);
      return;
    }
    if (typeof window !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(entity.code);
    }
    void message.success("ID copied");
  }, [entity, onCopyCode, message]);

  const handlePopOutNewTab = useCallback(() => {
    if (!entity) return;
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
  }, [entity, onOpenInNewTab]);

  const statusMenuItems = useMemo(() => {
    if (!entity) return [];
    return buildStatusMenuItems({
      entity,
      auth,
      onTransition: (status) => {
        void handleTransition(status);
      },
    });
  }, [entity, auth, handleTransition]);

  const priorityMenuItems = useMemo(() => {
    if (!entity) return [];
    return buildPriorityMenuItems({
      entity,
      onPriorityChange: (priority) => {
        void handlePriorityChange(priority);
      },
    });
  }, [entity, handlePriorityChange]);

  const moreMenuItems = useMemo(() => {
    if (!entity) return [];
    return buildMoreMenuItems({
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
  }, [
    entity,
    editable,
    onCopyLink,
    handleCopyId,
    handlePopOutNewTab,
    onCopyMarkdownLink,
    onFocusTask,
    onClose,
    runEntityUpdate,
    client,
    auth,
    onDeleteEntity,
    modal,
  ]);

  return {
    containerMode,
    rightCollapsed,
    rightTab,
    setRightTab,
    toggleContainerMode,
    toggleRightCollapsed,
    handleCopyId,
    handlePopOutNewTab,
    statusMenuItems,
    priorityMenuItems,
    moreMenuItems,
  };
}
