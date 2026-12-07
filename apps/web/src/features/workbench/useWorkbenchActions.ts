import { useQueryClient } from "@tanstack/react-query";
import { App as AntdApp } from "antd";
import { useCallback } from "react";
import type { AuthSessionContext, RealmDataClient } from "../../domain/client";
import type { TaskGroupBy } from "../../domain/taskTree";
import type { Task, TaskPriority } from "../../domain/types";
import type { InlineTaskDraft } from "../../ui/InlineTaskComposer";
import type { DetailContainerMode } from "../EntityDetailView";
import type { ViewMode } from "./useWorkbenchUrlState";

export function useWorkbenchActions(params: {
  client: RealmDataClient;
  auth: AuthSessionContext;
  groupBy: TaskGroupBy;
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
    setSelectedEntityId,
    setDetailMode,
    setActiveKind,
    setViewMode,
    setFocusedTaskId,
    setErrorMsg,
  } = params;

  const { message } = AntdApp.useApp();
  const queryClient = useQueryClient();

  const handleQuickCreateSubtask = useCallback(
    async (parentTask: Task, title: string, draft?: InlineTaskDraft) => {
      setErrorMsg(null);
      const suffix = Date.now().toString(36).toUpperCase().slice(-4);
      try {
        await client.createTask(
          {
            code: `${parentTask.code}-${suffix}`,
            name: title,
            taskType:
              (draft?.taskType as Task["taskType"]) ?? parentTask.taskType,
            priority: (draft?.priority as TaskPriority) ?? parentTask.priority,
            contextId: parentTask.contextId,
            parentTaskId: parentTask.id,
            deferUntil: draft?.deferUntil ?? null,
            plannedAt: draft?.plannedAt ?? null,
            dueAt: draft?.dueAt ?? null,
            estimatedHours: draft?.estimatedHours ?? null,
            taskKind: draft?.taskKind ?? "task",
          },
          auth,
        );
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["entities"] }),
          queryClient.invalidateQueries({ queryKey: ["relationships"] }),
        ]);
      } catch (err) {
        setErrorMsg(
          `Failed to create subtask: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [auth, client, queryClient, setErrorMsg],
  );

  const handleQuickCreateTaskInGroup = useCallback(
    async (groupKey: string, title: string, draft?: InlineTaskDraft) => {
      setErrorMsg(null);
      const suffix = Date.now().toString(36).toUpperCase().slice(-5);
      try {
        const created = await client.createTask(
          {
            code: `TSK-${suffix}`,
            name: title,
            taskType: (draft?.taskType as Task["taskType"]) ?? "animation",
            priority:
              groupBy === "priority"
                ? (groupKey as TaskPriority)
                : ((draft?.priority as TaskPriority) ?? "none"),
            deferUntil: draft?.deferUntil ?? null,
            plannedAt: draft?.plannedAt ?? null,
            dueAt: draft?.dueAt ?? null,
            estimatedHours: draft?.estimatedHours ?? null,
            taskKind: draft?.taskKind ?? "task",
          },
          auth,
        );
        if (groupBy === "status" && groupKey !== "todo") {
          try {
            await client.transitionEntityStatus(
              created.id,
              groupKey,
              `Quick create in ${groupKey}`,
              auth,
            );
          } catch {
            void message.info(
              "Task created in Todo (direct transition to this status is disallowed)",
            );
          }
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["entities"] }),
          queryClient.invalidateQueries({ queryKey: ["relationships"] }),
        ]);
      } catch (err) {
        setErrorMsg(
          `Failed to create task: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [auth, client, groupBy, message, queryClient, setErrorMsg],
  );

  const handleFocusTask = useCallback(
    (taskId: string) => {
      setActiveKind("task");
      setViewMode("outliner");
      setFocusedTaskId(taskId);
    },
    [setActiveKind, setFocusedTaskId, setViewMode],
  );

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

  return {
    handleQuickCreateSubtask,
    handleQuickCreateTaskInGroup,
    handleFocusTask,
    handleCopyEntityLink,
    handleCopyMarkdownLink,
    handleCopyEntityCode,
    handleOpenInNewTab,
    handleOpenInDrawer,
  };
}
