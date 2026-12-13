import { useQueryClient } from "@tanstack/react-query";
import { App as AntdApp } from "antd";
import { useCallback } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import {
  toTaskFunctionalClassIri,
  toTaskTypeIri,
} from "../../domain/taskTaxonomy";
import type { TaskGroupBy } from "../../domain/taskTree";
import type {
  ContextType,
  RealmEntity,
  Relationship,
  Task,
  TaskPriority,
} from "../../domain/types";
import type { InlineTaskDraft } from "../../ui/InlineTaskComposer";
import type { DetailContainerMode } from "../EntityDetailView";
import { useUndoOptional } from "../undo/UndoContext";
import type { ViewMode } from "./useWorkbenchUrlState";

export function useWorkbenchActions(params: {
  client: RealmDataClient;
  auth: AuthSessionContext;
  groupBy: TaskGroupBy;
  selectedContextId?: string | null;
  relationships: readonly Relationship[];
  entityById: ReadonlyMap<string, RealmEntity>;
  selectContext: (contextId: string | null) => void;
  setSelectedEntityId: (id: string | null) => void;
  setDetailMode: (mode: DetailContainerMode) => void;
  setActiveKind: (kind: "task") => void;
  setViewMode: (mode: ViewMode) => void;
  setFocusedTaskId: (id: string | null) => void;
  setErrorMsg: (msg: string | null) => void;
}) {
  const {
    client,
    auth,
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
  } = params;

  const { message } = AntdApp.useApp();
  const queryClient = useQueryClient();
  const undo = useUndoOptional();

  const buildEntityUrl = useCallback(
    (entity: { id: string; entityKind: string }) => {
      const url = new URL(window.location.href);
      url.searchParams.set("kind", entity.entityKind);
      url.searchParams.set("detail", entity.id);
      return url.toString();
    },
    [],
  );

  const handleCopyEntityLink = useCallback(
    (entity: { id: string; entityKind: string }) => {
      if (typeof window === "undefined") {
        return;
      }
      const targetUrl = buildEntityUrl(entity);
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(targetUrl);
      }
      void message.success("Link copied");
    },
    [buildEntityUrl, message],
  );

  const handleQuickCreateSubtask = useCallback(
    async (parentTask: Task, title: string, draft?: InlineTaskDraft) => {
      setErrorMsg(null);
      const suffix = Date.now().toString(36).toUpperCase().slice(-4);
      try {
        const nextFunctionalClass =
          (draft?.hasTaskFunctionalClass as
            | Task["taskFunctionalClass"]
            | undefined) ?? parentTask.taskFunctionalClass;
        const nextStructuralClass =
          (draft?.hasTaskType as Task["taskStructuralClass"] | undefined) ??
          "abstract_task";
        const created = await client.createTask(
          {
            code: `${parentTask.code}-${suffix}`,
            name: title,
            taskFunctionalClass: nextFunctionalClass,
            taskStructuralClass: nextStructuralClass,
            hasTaskType: toTaskTypeIri(nextStructuralClass),
            hasTaskFunctionalClass:
              toTaskFunctionalClassIri(nextFunctionalClass),
            priority: (draft?.priority as TaskPriority) ?? parentTask.priority,
            contextId:
              draft?.contextId !== undefined
                ? draft.contextId
                : parentTask.contextId,
            parentTaskId: parentTask.id,
            deferUntil: draft?.deferUntil ?? null,
            plannedAt: draft?.plannedAt ?? null,
            dueAt: draft?.dueAt ?? null,
            estimatedHours: draft?.estimatedHours ?? null,
          },
          auth,
        );
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["entities"] }),
          queryClient.invalidateQueries({ queryKey: ["relationships"] }),
        ]);
        if (undo && !undo.isApplying) {
          undo.pushUndo(
            {
              category: "create",
              label: `Create subtask "${title}"`,
              subtitle: `in ${parentTask.name}`,
              undo: async () => {
                await client.deleteEntity(created.id, auth);
              },
              redo: async () => {
                await client.restoreEntity(created.id, false, auth);
              },
              toastActions: (cmdId) => [
                {
                  key: "undo",
                  label: "Undo",
                  shortcutHint: "Z",
                  onClick: async () => {
                    await undo.undoCommandById(cmdId);
                  },
                },
                {
                  key: "copy-url",
                  label: "Copy URL",
                  shortcutHint: "2",
                  onClick: () => {
                    handleCopyEntityLink(created);
                  },
                },
                {
                  key: "view-task",
                  label: "View task",
                  shortcutHint: "1",
                  primary: true,
                  onClick: () => {
                    setSelectedEntityId(created.id);
                  },
                },
              ],
            },
            {
              showToast: true,
              toastTitle: `Created subtask "${title}"`,
            },
          );
        }
      } catch (err) {
        setErrorMsg(
          `Failed to create subtask: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [
      auth,
      client,
      queryClient,
      setErrorMsg,
      undo,
      handleCopyEntityLink,
      setSelectedEntityId,
    ],
  );

  const handleQuickCreateTaskInGroup = useCallback(
    async (groupKey: string, title: string, draft?: InlineTaskDraft) => {
      setErrorMsg(null);
      const suffix = Date.now().toString(36).toUpperCase().slice(-5);
      try {
        const nextFunctionalClass =
          (draft?.hasTaskFunctionalClass as
            | Task["taskFunctionalClass"]
            | undefined) ?? "animation";
        const nextStructuralClass =
          (draft?.hasTaskType as Task["taskStructuralClass"] | undefined) ??
          "abstract_task";
        const created = await client.createTask(
          {
            code: `TSK-${suffix}`,
            name: title,
            taskFunctionalClass: nextFunctionalClass,
            taskStructuralClass: nextStructuralClass,
            hasTaskType: toTaskTypeIri(nextStructuralClass),
            hasTaskFunctionalClass:
              toTaskFunctionalClassIri(nextFunctionalClass),
            priority:
              groupBy === "priority"
                ? (groupKey as TaskPriority)
                : ((draft?.priority as TaskPriority) ?? "none"),
            contextId:
              draft?.contextId !== undefined
                ? draft.contextId
                : groupBy === "context" && groupKey !== "__no_context__"
                  ? groupKey
                  : (selectedContextId ?? null),
            deferUntil: draft?.deferUntil ?? null,
            plannedAt: draft?.plannedAt ?? null,
            dueAt: draft?.dueAt ?? null,
            estimatedHours: draft?.estimatedHours ?? null,
          },
          auth,
        );
        if (
          groupBy === "status" &&
          groupKey !== "ready" &&
          groupKey !== "created"
        ) {
          try {
            await client.transitionEntityStatus(
              created.id,
              groupKey,
              `Quick create in ${groupKey}`,
              auth,
            );
          } catch {
            void message.info(
              "Task created in Ready (direct transition to this status is disallowed)",
            );
          }
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["entities"] }),
          queryClient.invalidateQueries({ queryKey: ["relationships"] }),
        ]);
        if (undo && !undo.isApplying) {
          undo.pushUndo(
            {
              category: "create",
              label: `Create task "${title}"`,
              undo: async () => {
                await client.deleteEntity(created.id, auth);
              },
              redo: async () => {
                await client.restoreEntity(created.id, false, auth);
              },
              toastActions: (cmdId) => [
                {
                  key: "undo",
                  label: "Undo",
                  shortcutHint: "Z",
                  onClick: async () => {
                    await undo.undoCommandById(cmdId);
                  },
                },
                {
                  key: "copy-url",
                  label: "Copy URL",
                  shortcutHint: "2",
                  onClick: () => {
                    handleCopyEntityLink(created);
                  },
                },
                {
                  key: "view-task",
                  label: "View task",
                  shortcutHint: "1",
                  primary: true,
                  onClick: () => {
                    setSelectedEntityId(created.id);
                  },
                },
              ],
            },
            {
              showToast: true,
              toastTitle: `Created task "${title}"`,
            },
          );
        }
      } catch (err) {
        setErrorMsg(
          `Failed to create task: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [
      auth,
      client,
      groupBy,
      message,
      queryClient,
      selectedContextId,
      setErrorMsg,
      undo,
      handleCopyEntityLink,
      setSelectedEntityId,
    ],
  );

  const handleFocusTask = useCallback(
    (taskId: string) => {
      setActiveKind("task");
      setViewMode("outliner");
      setFocusedTaskId(taskId);
    },
    [setActiveKind, setFocusedTaskId, setViewMode],
  );

  const handleCopyMarkdownLink = useCallback(
    (entity: { id: string; entityKind: string; name: string }) => {
      if (typeof window === "undefined") {
        return;
      }
      const targetUrl = buildEntityUrl(entity);
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(`[${entity.name}](${targetUrl})`);
      }
      void message.success("Markdown link copied");
    },
    [buildEntityUrl, message],
  );

  const handleCopyEntityCode = useCallback(
    (entity: { code: string }) => {
      if (typeof window === "undefined") {
        return;
      }
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(entity.code);
      }
      void message.success("ID copied");
    },
    [message],
  );

  const handleOpenInNewTab = useCallback(
    (entity: { id: string; entityKind: string }) => {
      if (typeof window === "undefined") {
        return;
      }
      window.open(buildEntityUrl(entity), "_blank", "noopener,noreferrer");
    },
    [buildEntityUrl],
  );

  const handleOpenInDrawer = useCallback(
    (task: Task) => {
      setDetailMode("drawer");
      setSelectedEntityId(task.id);
    },
    [setDetailMode, setSelectedEntityId],
  );

  const handleConvertTaskToContext = useCallback(
    async (task: Task, contextType: ContextType) => {
      setErrorMsg(null);
      const prevContextId = selectedContextId ?? null;
      const suffix = Date.now().toString(36).toUpperCase().slice(-5);
      try {
        const newContext = await client.createContext(
          {
            code: `CTX-${suffix}`,
            name: task.name,
            contextType,
            parentContextId: task.contextId ?? null,
          },
          auth,
        );

        if (task.description) {
          await client.updateEntity(
            {
              id: newContext.id,
              entityKind: "context",
              description: task.description,
            },
            auth,
          );
        }
        if (task.notes?.trim()) {
          await client.setEntityNotes(newContext.id, task.notes, auth);
        }
        if (task.externalLinks && task.externalLinks.length > 0) {
          await client.setEntityExternalLinks(
            newContext.id,
            task.externalLinks,
            auth,
          );
        }

        const directSubtaskRels = relationships.filter(
          (r) => r.relationshipType === "PART_OF" && r.targetId === task.id,
        );
        const movedChildren: Array<{
          id: string;
          prevContextId: string | null;
          sortOrder: number;
        }> = [];

        for (const rel of directSubtaskRels) {
          const child = entityById.get(rel.sourceId);
          if (child?.entityKind !== "task" || child.deletedAt) {
            continue;
          }
          movedChildren.push({
            id: child.id,
            prevContextId: child.contextId ?? null,
            sortOrder: child.sortOrder ?? 1000,
          });
          await client.moveTask(child.id, null, child.sortOrder ?? 1000, auth);
          await client.updateEntity(
            { id: child.id, entityKind: "task", contextId: newContext.id },
            auth,
          );
        }

        await client.deleteEntity(task.id, auth);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["entities"] }),
          queryClient.invalidateQueries({ queryKey: ["relationships"] }),
          queryClient.invalidateQueries({ queryKey: ["trash"] }),
        ]);
        selectContext(newContext.id);

        if (undo) {
          undo.pushUndo({
            category: "batch",
            label: `Convert "${task.name}" to Context`,
            subtitle:
              movedChildren.length > 0
                ? `Migrated ${movedChildren.length} subtask${movedChildren.length > 1 ? "s" : ""}`
                : undefined,
            undo: async () => {
              await client.restoreEntity(task.id, false, auth);
              for (const child of movedChildren) {
                await client.updateEntity(
                  {
                    id: child.id,
                    entityKind: "task",
                    contextId: child.prevContextId,
                  },
                  auth,
                );
                await client.moveTask(child.id, task.id, child.sortOrder, auth);
              }
              await client.deleteEntity(newContext.id, auth);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["entities"] }),
                queryClient.invalidateQueries({ queryKey: ["relationships"] }),
                queryClient.invalidateQueries({ queryKey: ["trash"] }),
              ]);
              selectContext(prevContextId);
            },
            redo: async () => {
              await client.restoreEntity(newContext.id, false, auth);
              for (const child of movedChildren) {
                await client.moveTask(child.id, null, child.sortOrder, auth);
                await client.updateEntity(
                  {
                    id: child.id,
                    entityKind: "task",
                    contextId: newContext.id,
                  },
                  auth,
                );
              }
              await client.deleteEntity(task.id, auth);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["entities"] }),
                queryClient.invalidateQueries({ queryKey: ["relationships"] }),
                queryClient.invalidateQueries({ queryKey: ["trash"] }),
              ]);
              selectContext(newContext.id);
            },
            toastActions: (cmdId) => [
              {
                key: "undo",
                label: "Undo",
                shortcutHint: "Z",
                onClick: () => {
                  void undo.undoCommandById(cmdId);
                },
              },
              {
                key: "open-details",
                label: "Open details",
                primary: true,
                onClick: () => {
                  setSelectedEntityId(newContext.id);
                },
              },
            ],
          });
        } else {
          void message.success("Converted to Context");
        }
      } catch (err) {
        setErrorMsg(
          `Failed to convert task to context: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [
      auth,
      client,
      entityById,
      message,
      queryClient,
      relationships,
      selectContext,
      selectedContextId,
      setErrorMsg,
      setSelectedEntityId,
      undo,
    ],
  );

  return {
    handleQuickCreateSubtask,
    handleQuickCreateTaskInGroup,
    handleFocusTask,
    handleCopyEntityLink,
    handleCopyMarkdownLink,
    handleCopyEntityCode,
    handleOpenInNewTab,
    handleOpenInDrawer,
    handleConvertTaskToContext,
  };
}
