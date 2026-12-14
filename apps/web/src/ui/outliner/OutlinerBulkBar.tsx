import { useMemo } from "react";
import type { SchedulePatch } from "../SchedulePopover";
import { OutlinerBatchActionBar } from "./OutlinerBatchActionBar";
import type {
  OutlinerTaskItem,
  TaskActionDescriptor,
  TaskPlacement,
} from "./outlinerTypes";

export interface OutlinerBulkBarProps<TTask extends OutlinerTaskItem> {
  selectedIds: readonly string[];
  onClearSelection: () => void;
  placementMap: Map<string, TaskPlacement<TTask>>;
  getTaskActions?:
    | ((task: TTask) => readonly TaskActionDescriptor[])
    | undefined;
  onBatchAction?: ((action: string, taskIds: string[]) => void) | undefined;
  onTaskAction?: ((task: TTask, actionKey: string) => void) | undefined;
  onChangePriority?:
    | ((task: TTask, priority: number | null) => Promise<void> | void)
    | undefined;
  onUpdateSchedule?:
    | ((task: TTask, patch: SchedulePatch) => Promise<void> | void)
    | undefined;
  onAssignTaskContext?:
    | ((
        task: TTask,
        contextId: string,
        contextLabel?: string,
      ) => Promise<void> | void)
    | undefined;
  onToggleArchive?: ((task: TTask) => Promise<void> | void) | undefined;
  onDeleteTask?: ((task: TTask) => Promise<void> | void) | undefined;
  contextOptions?: ReadonlyArray<{ id: string; label: string }> | undefined;
}

export function OutlinerBulkBar<TTask extends OutlinerTaskItem>({
  selectedIds,
  onClearSelection,
  placementMap,
  getTaskActions,
  onBatchAction,
  onTaskAction,
  onChangePriority,
  onUpdateSchedule,
  onAssignTaskContext,
  onToggleArchive,
  onDeleteTask,
  contextOptions,
}: OutlinerBulkBarProps<TTask>) {
  const commonActions = useMemo<TaskActionDescriptor[]>(() => {
    if (selectedIds.length === 0 || !getTaskActions) return [];
    const selectedTasks = selectedIds
      .map((id) => placementMap.get(id)?.task)
      .filter((t): t is TTask => Boolean(t));
    if (selectedTasks.length === 0) return [];

    const firstTask = selectedTasks[0];
    if (!firstTask) return [];
    const firstTaskActions = getTaskActions(firstTask);
    return firstTaskActions.filter((action) =>
      selectedTasks.every((task) =>
        getTaskActions(task).some((other) => other.key === action.key),
      ),
    );
  }, [selectedIds, getTaskActions, placementMap]);

  if (selectedIds.length === 0) {
    return null;
  }

  const handleExecuteAction = async (actionKey: string) => {
    if (onBatchAction) {
      onBatchAction(actionKey, [...selectedIds]);
    } else if (onTaskAction) {
      for (const id of selectedIds) {
        const task = placementMap.get(id)?.task;
        if (task) {
          onTaskAction(task, actionKey);
        }
      }
    }
  };

  const handleBatchSetPriority = async (priority: number | null) => {
    if (onBatchAction) {
      onBatchAction(`priority:${priority ?? "none"}`, [...selectedIds]);
    } else if (onChangePriority) {
      for (const id of selectedIds) {
        const task = placementMap.get(id)?.task;
        if (task) {
          await onChangePriority(task, priority);
        }
      }
    }
  };

  const handleBatchSchedule = async (patch: SchedulePatch) => {
    if (onBatchAction) {
      onBatchAction("schedule", [...selectedIds]);
    } else if (onUpdateSchedule) {
      for (const id of selectedIds) {
        const task = placementMap.get(id)?.task;
        if (task) {
          await onUpdateSchedule(task, patch);
        }
      }
    }
  };

  const handleBatchSetContext = async (contextId: string | null) => {
    if (onBatchAction) {
      onBatchAction(`context:${contextId ?? "none"}`, [...selectedIds]);
    } else if (onAssignTaskContext) {
      const label =
        contextOptions?.find((c) => c.id === contextId)?.label ?? "";
      for (const id of selectedIds) {
        const task = placementMap.get(id)?.task;
        if (task && contextId) {
          await onAssignTaskContext(task, contextId, label);
        }
      }
    }
  };

  const handleBatchArchive = async () => {
    if (onBatchAction) {
      onBatchAction("archive", [...selectedIds]);
    } else if (onToggleArchive) {
      for (const id of selectedIds) {
        const task = placementMap.get(id)?.task;
        if (task) {
          await onToggleArchive(task);
        }
      }
    }
  };

  const handleBatchDelete = async () => {
    if (onBatchAction) {
      onBatchAction("delete", [...selectedIds]);
    } else if (onDeleteTask) {
      for (const id of selectedIds) {
        const task = placementMap.get(id)?.task;
        if (task) {
          await onDeleteTask(task);
        }
      }
    }
  };

  return (
    <OutlinerBatchActionBar
      selectedIds={selectedIds}
      onClearSelection={onClearSelection}
      commonActions={commonActions}
      onExecuteAction={handleExecuteAction}
      onBatchSetPriority={handleBatchSetPriority}
      onBatchSchedule={handleBatchSchedule}
      onBatchSetContext={handleBatchSetContext}
      onBatchArchive={handleBatchArchive}
      onBatchDelete={handleBatchDelete}
      {...(contextOptions ? { contextOptions } : {})}
    />
  );
}
