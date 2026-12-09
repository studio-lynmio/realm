import { Tooltip, Typography } from "antd";
import { useState } from "react";
import type { AuthSessionContext } from "../../domain/client";
import {
  getAllowedNextStatuses,
  getStatusCategory,
  STATUS_CATEGORY_LABELS,
} from "../../domain/stateMachine";
import { isDescendantTask } from "../../domain/taskTree";
import type { Relationship, Task } from "../../domain/types";
import { DetailActionRow, DetailSectionHeader } from "../../ui/DetailSection";
import {
  InlineTaskComposer,
  type InlineTaskDraft,
} from "../../ui/InlineTaskComposer";
import { IconAdd, IconSubtasks } from "../../ui/icons";
import type { TaskActionDescriptor } from "../../ui/outliner/outlinerTypes";
import { TaskOutlinerTable } from "../../ui/TaskOutlinerTable";

export interface EntitySubtasksSectionProps {
  entity: Task;
  auth: AuthSessionContext;
  relationships: readonly Relationship[];
  subtaskGroups: ReadonlyArray<{
    key: string;
    label: string;
    nodes: import("../../domain/taskTree").TaskTreeNode[];
  }>;
  totalDescendants: number;
  composerVisibleFields: readonly string[];
  composerFieldOptions: ReadonlyArray<{ key: string; label: string }>;
  onChangeComposerFields?: (keys: string[]) => void;
  taskTypeOptions?: readonly string[] | undefined;
  defaultContextId?: string | null | undefined;
  contextOptions?: ReadonlyArray<{ id: string; label: string }> | undefined;
  onSelectEntityId?: (id: string) => void;
  onFocusTask?: (taskId: string) => void;
  onClose: () => void;
  onCopyLink?: (entity: Task) => void;
  onCopyMarkdownLink?: (entity: Task) => void;
  onCopyCode?: (entity: Task) => void;
  onOpenInNewTab?: (entity: Task) => void;
  onOpenInDrawer?: (task: Task) => void;
  onToggleArchive?: (entity: Task) => Promise<void> | void;
  onDeleteEntity?: (entity: Task) => Promise<void> | void;
  onRenameTask?: (task: Task, nextName: string) => Promise<void> | void;
  onCreateSubtask?: (
    parentTask: Task,
    title: string,
    draft?: InlineTaskDraft,
  ) => Promise<void> | void;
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
  getTaskActions?: (task: Task) => readonly TaskActionDescriptor[];
  onTaskAction?: (task: Task, actionKey: string) => void;
}

export function EntitySubtasksSection({
  entity,
  auth,
  relationships,
  subtaskGroups,
  totalDescendants,
  composerVisibleFields,
  composerFieldOptions,
  onChangeComposerFields,
  taskTypeOptions,
  defaultContextId,
  contextOptions,
  onSelectEntityId,
  onFocusTask,
  onClose,
  onCopyLink,
  onCopyMarkdownLink,
  onCopyCode,
  onOpenInNewTab,
  onOpenInDrawer,
  onToggleArchive,
  onDeleteEntity,
  onRenameTask,
  onCreateSubtask,
  onTransitionTaskStatus,
  onChangeTaskPriority,
  onMoveTask,
  getTaskActions,
  onTaskAction,
}: EntitySubtasksSectionProps) {
  const [addingRootSubtask, setAddingRootSubtask] = useState(false);
  const [subtasksCollapsed, setSubtasksCollapsed] = useState(false);
  const hasSubtasks = (subtaskGroups[0]?.nodes.length ?? 0) > 0;

  return (
    <div>
      {(hasSubtasks || addingRootSubtask) && (
        <DetailSectionHeader
          collapsed={subtasksCollapsed}
          onToggle={() => setSubtasksCollapsed((prev) => !prev)}
          toggleAriaLabel={
            subtasksCollapsed ? "Expand subtasks" : "Collapse subtasks"
          }
          title={
            <span
              style={{
                display: "inline-flex",
                alignItems: "baseline",
                gap: 8,
              }}
            >
              <Typography.Text
                strong
                style={{
                  fontSize: "var(--fs-section)",
                  fontWeight: 600,
                  color: "var(--text-1)",
                }}
              >
                Subtasks
              </Typography.Text>
              {totalDescendants > 0 && (
                <span
                  style={{
                    fontSize: "var(--fs-meta)",
                    fontWeight: 500,
                    color: "var(--text-3)",
                  }}
                >
                  {totalDescendants}
                </span>
              )}
            </span>
          }
          extra={
            hasSubtasks && onCreateSubtask ? (
              <Tooltip title="Add subtask" placement="top">
                <button
                  type="button"
                  aria-label="Add subtask"
                  className="realm-subtle-icon-btn"
                  onClick={() => {
                    setSubtasksCollapsed(false);
                    setAddingRootSubtask(true);
                  }}
                >
                  <IconAdd size={14} />
                </button>
              </Tooltip>
            ) : null
          }
        />
      )}

      {!subtasksCollapsed &&
        !hasSubtasks &&
        addingRootSubtask &&
        onCreateSubtask && (
          <div style={{ marginTop: 6 }}>
            <InlineTaskComposer
              keepOpenOnSubmit
              defaultContextId={defaultContextId ?? entity.contextId}
              contextOptions={contextOptions}
              visibleFields={composerVisibleFields}
              fieldOptions={composerFieldOptions}
              onChangeVisibleFields={onChangeComposerFields}
              {...(taskTypeOptions ? { taskTypeOptions } : {})}
              placeholder="Add subtask... (Enter to save, Esc to cancel)"
              onSubmit={async (draft) => {
                await onCreateSubtask(entity, draft.title, draft);
              }}
              onCancel={() => {
                setAddingRootSubtask(false);
              }}
            />
          </div>
        )}

      {!hasSubtasks && !addingRootSubtask && onCreateSubtask && (
        <DetailActionRow
          icon={<IconSubtasks size={15} />}
          label="Add subtask"
          onClick={() => {
            setSubtasksCollapsed(false);
            setAddingRootSubtask(true);
          }}
        />
      )}

      {!subtasksCollapsed && hasSubtasks && (
        <TaskOutlinerTable<Task>
          compact
          showGroupHeaders={false}
          alignGlyphToCss="var(--detail-content-indent)"
          rootTaskId={entity.id}
          groups={subtaskGroups}
          defaultContextId={defaultContextId ?? entity.contextId}
          contextOptions={contextOptions}
          getAllowedNextStatuses={(task) =>
            getAllowedNextStatuses({
              role: auth.role,
              sub: auth.sub,
              actorId: auth.actorId,
              entity: task,
            })
          }
          getStatusStage={(status) => {
            const cat = getStatusCategory("task", status);
            return {
              key: cat,
              label: STATUS_CATEGORY_LABELS[cat],
            };
          }}
          isDescendant={(ancestorId, candidateId) =>
            isDescendantTask(ancestorId, candidateId, relationships)
          }
          onOpenDetail={(task) => onSelectEntityId?.(task.id)}
          onFocusTask={(task) => {
            onFocusTask?.(task.id);
            onClose();
          }}
          {...(onCopyLink ? { onCopyLink } : {})}
          {...(onCopyMarkdownLink ? { onCopyMarkdownLink } : {})}
          {...(onCopyCode ? { onCopyCode } : {})}
          {...(onOpenInNewTab ? { onOpenInNewTab } : {})}
          {...(onOpenInDrawer ? { onOpenInDrawer } : {})}
          {...(onToggleArchive ? { onToggleArchive } : {})}
          {...(onDeleteEntity ? { onDeleteTask: onDeleteEntity } : {})}
          onRenameTask={(task, nextName) => onRenameTask?.(task, nextName)}
          onCreateSubtask={(parentTask, title) =>
            onCreateSubtask?.(parentTask, title)
          }
          onTransitionStatus={(task, toStatus) =>
            onTransitionTaskStatus?.(task, toStatus)
          }
          onChangePriority={(task, priority) =>
            onChangeTaskPriority?.(task, priority)
          }
          {...(onMoveTask ? { onMoveTask } : {})}
          {...(getTaskActions ? { getTaskActions } : {})}
          {...(onTaskAction ? { onTaskAction } : {})}
        />
      )}

      {!subtasksCollapsed && hasSubtasks && onCreateSubtask && (
        <div
          style={{ marginTop: 4, paddingLeft: "var(--detail-content-indent)" }}
        >
          {addingRootSubtask ? (
            <InlineTaskComposer
              keepOpenOnSubmit
              defaultContextId={defaultContextId ?? entity.contextId}
              contextOptions={contextOptions}
              visibleFields={composerVisibleFields}
              fieldOptions={composerFieldOptions}
              onChangeVisibleFields={onChangeComposerFields}
              {...(taskTypeOptions ? { taskTypeOptions } : {})}
              placeholder="Add subtask... (Enter to save, Esc to cancel)"
              onSubmit={async (draft) => {
                await onCreateSubtask(entity, draft.title, draft);
              }}
              onCancel={() => {
                setAddingRootSubtask(false);
              }}
            />
          ) : (
            <button
              type="button"
              className="realm-add-task-btn"
              style={{ padding: "7px 0" }}
              onClick={() => {
                setAddingRootSubtask(true);
              }}
            >
              <IconAdd size={13} />
              <span>Add subtask</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
