import {
  ArrowsDownUp,
  CaretDown,
  CaretRight,
  CaretUp,
} from "@phosphor-icons/react";
import { Dropdown, type MenuProps, Tooltip, Typography } from "antd";
import { useCallback, useMemo, useState } from "react";
import type { AuthSessionContext } from "../../domain/client";
import {
  getAllowedNextStatuses,
  getTaskLifecyclePhase,
  TASK_LIFECYCLE_PHASE_LABELS,
} from "../../domain/stateMachine";
import {
  createTaskComparator,
  isDescendantTask,
  type TaskTreeNode,
} from "../../domain/taskTree";
import type {
  ActionsColumnConfig,
  EntityExternalLink,
  Relationship,
  SortDirection,
  StatusColumnConfig,
  Task,
  TaskPriority,
  TaskSortBy,
  TaskStatus,
} from "../../domain/types";
import {
  DEFAULT_GLOBAL_COLUMN_PRESETS,
  NEUTRAL_VIEW_OPTIONS,
  type OwnerDisplayMode,
} from "../../domain/viewSettings";
import { DetailActionRow, DetailSectionHeader } from "../../ui/DetailSection";
import type {
  ExternalLinkRuleView,
  ResolvedExternalLinkView,
} from "../../ui/ExternalLinksControl";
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
  onChangeComposerFields?: ((keys: string[]) => void) | undefined;
  taskTypeOptions?: readonly string[] | undefined;
  defaultContextId?: string | null | undefined;
  contextOptions?: ReadonlyArray<{ id: string; label: string }> | undefined;
  dimFinalized?: boolean | undefined;
  ownerDisplayMode?: OwnerDisplayMode | undefined;
  showActionTooltips?: boolean | undefined;
  onSelectEntityId?: ((id: string) => void) | undefined;
  onFocusTask?: ((taskId: string) => void) | undefined;
  onClose: () => void;
  onCopyLink?: ((entity: Task) => void) | undefined;
  onCopyMarkdownLink?: ((entity: Task) => void) | undefined;
  onCopyCode?: ((entity: Task) => void) | undefined;
  onOpenInNewTab?: ((entity: Task) => void) | undefined;
  onOpenInDrawer?: ((task: Task) => void) | undefined;
  onToggleArchive?: ((entity: Task) => Promise<void> | void) | undefined;
  onDeleteEntity?: ((entity: Task) => Promise<void> | void) | undefined;
  onRenameTask?:
    | ((task: Task, nextName: string) => Promise<void> | void)
    | undefined;
  onCreateSubtask?:
    | ((
        parentTask: Task,
        title: string,
        draft?: InlineTaskDraft,
      ) => Promise<void> | void)
    | undefined;
  onTransitionTaskStatus?:
    | ((task: Task, toStatus: string) => Promise<void> | void)
    | undefined;
  onChangeTaskPriority?:
    | ((task: Task, priority: TaskPriority) => Promise<void> | void)
    | undefined;
  onMoveTask?:
    | ((
        taskId: string,
        newParentTaskId: string | null,
        sortOrder: number,
      ) => Promise<void> | void)
    | undefined;
  getTaskOwnerLabel?: ((task: Task) => string | null) | undefined;
  getTaskActions?:
    | ((task: Task) => readonly TaskActionDescriptor[])
    | undefined;
  onTaskAction?: ((task: Task, actionKey: string) => void) | undefined;
  externalLinkRules?: readonly ExternalLinkRuleView[] | undefined;
  onSaveExternalLinkRules?:
    | ((nextRules: ExternalLinkRuleView[]) => void)
    | undefined;
  resolveTaskExternalLinks?:
    | ((task: Task) => readonly ResolvedExternalLinkView[])
    | undefined;
  resolveCandidateExternalLink?:
    | ((url: string) => ResolvedExternalLinkView | null)
    | undefined;
  onSaveTaskExternalLinks?:
    | ((task: Task, nextLinks: EntityExternalLink[]) => Promise<void> | void)
    | undefined;
  actionsColumnConfig?: ActionsColumnConfig | undefined;
  statusColumnConfig?: StatusColumnConfig | undefined;
}

function sortTreeNodes(
  nodes: readonly TaskTreeNode[],
  comparator: (a: Task, b: Task) => number,
): TaskTreeNode[] {
  return [...nodes]
    .sort((a, b) => comparator(a.task, b.task))
    .map((node) => {
      if (!node.subRows || node.subRows.length === 0) {
        return node;
      }
      return {
        ...node,
        subRows: sortTreeNodes(node.subRows, comparator),
      };
    });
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
  dimFinalized,
  ownerDisplayMode,
  showActionTooltips,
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
  getTaskOwnerLabel,
  getTaskActions,
  onTaskAction,
  externalLinkRules,
  onSaveExternalLinkRules,
  resolveTaskExternalLinks,
  resolveCandidateExternalLink,
  onSaveTaskExternalLinks,
  actionsColumnConfig,
  statusColumnConfig,
}: EntitySubtasksSectionProps) {
  const [addingRootSubtask, setAddingRootSubtask] = useState(false);
  const [subtasksCollapsed, setSubtasksCollapsed] = useState(false);
  const [sortBy, setSortBy] = useState<TaskSortBy>("manual");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [collapsedTaskIds, setCollapsedTaskIds] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [showFinalized, setShowFinalized] = useState(false);

  const rawNodes = subtaskGroups[0]?.nodes ?? [];
  const hasSubtasks = rawNodes.length > 0;

  const defaultOutlinerColumns = useMemo(
    () =>
      DEFAULT_GLOBAL_COLUMN_PRESETS.outliner?.find((p) => p.id === "default")
        ?.visibleColumns ?? ["owner", "status", "priority", "dates", "actions"],
    [],
  );

  const sortedNodes = useMemo(() => {
    if (sortBy === "manual") {
      return rawNodes;
    }
    const comparator = createTaskComparator(sortBy, sortDir);
    return sortTreeNodes(rawNodes, comparator);
  }, [rawNodes, sortBy, sortDir]);

  const { activeNodes, finalizedNodes } = useMemo(() => {
    const active: TaskTreeNode[] = [];
    const finalized: TaskTreeNode[] = [];
    for (const node of sortedNodes) {
      if (getTaskLifecyclePhase(node.task.status as TaskStatus) === "final") {
        finalized.push(node);
      } else {
        active.push(node);
      }
    }
    return { activeNodes: active, finalizedNodes: finalized };
  }, [sortedNodes]);

  const allParentTaskIds = useMemo(() => {
    const ids: string[] = [];
    function collect(nodes: readonly TaskTreeNode[]) {
      for (const n of nodes) {
        if (n.subRows && n.subRows.length > 0) {
          ids.push(n.task.id);
          collect(n.subRows);
        }
      }
    }
    collect(rawNodes);
    return ids;
  }, [rawNodes]);

  const allCollapsed =
    allParentTaskIds.length > 0 &&
    allParentTaskIds.every((id) => collapsedTaskIds.has(id));

  const handleToggleCollapseAll = useCallback(() => {
    if (allCollapsed) {
      setCollapsedTaskIds(new Set());
    } else {
      setCollapsedTaskIds(new Set(allParentTaskIds));
    }
  }, [allCollapsed, allParentTaskIds]);

  const handleToggleCollapseTask = useCallback(
    (taskId: string, _recursive?: boolean) => {
      setCollapsedTaskIds((prev) => {
        const next = new Set(prev);
        if (next.has(taskId)) {
          next.delete(taskId);
        } else {
          next.add(taskId);
        }
        return next;
      });
    },
    [],
  );

  const handleExpandSubtasks = useCallback((taskId: string) => {
    setCollapsedTaskIds((prev) => {
      if (!prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.delete(taskId);
      return next;
    });
  }, []);

  const handleCollapseSubtasks = useCallback((taskId: string) => {
    setCollapsedTaskIds((prev) => {
      if (prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.add(taskId);
      return next;
    });
  }, []);

  const sortMenuItems: MenuProps["items"] = useMemo(
    () => [
      {
        key: "manual",
        label: "Manual (Default)",
        onClick: () => {
          setSortBy("manual");
          setSortDir("desc");
        },
      },
      {
        key: "priority",
        label: "Priority",
        onClick: () => {
          setSortBy("priority");
          setSortDir("desc");
        },
      },
      {
        key: "completed_at",
        label: "Completed date",
        onClick: () => {
          setSortBy("completed_at");
          setSortDir("desc");
        },
      },
    ],
    [],
  );

  const outlinerCommonProps = useMemo(
    () => ({
      compact: true,
      showGroupHeaders: false,
      alignGlyphToCss: "var(--detail-content-indent)",
      rootTaskId: entity.id,
      defaultContextId: defaultContextId ?? entity.contextId,
      contextOptions,
      getAllowedNextStatuses: (task: Task) =>
        getAllowedNextStatuses({
          role: auth.role,
          sub: auth.sub,
          actorId: auth.actorId,
          entity: task,
        }),
      getStatusStage: (status: string) => {
        const phase = getTaskLifecyclePhase(status as TaskStatus);
        return {
          key: phase,
          label: TASK_LIFECYCLE_PHASE_LABELS[phase],
        };
      },
      isDescendant: (ancestorId: string, candidateId: string) =>
        isDescendantTask(ancestorId, candidateId, relationships),
      onOpenDetail: (task: Task) => onSelectEntityId?.(task.id),
      onFocusTask: (task: Task) => {
        onFocusTask?.(task.id);
        onClose();
      },
      ...(onCopyLink ? { onCopyLink } : {}),
      ...(onCopyMarkdownLink ? { onCopyMarkdownLink } : {}),
      ...(onCopyCode ? { onCopyCode } : {}),
      ...(onOpenInNewTab ? { onOpenInNewTab } : {}),
      ...(onOpenInDrawer ? { onOpenInDrawer } : {}),
      ...(onToggleArchive ? { onToggleArchive } : {}),
      ...(onDeleteEntity ? { onDeleteTask: onDeleteEntity } : {}),
      onRenameTask: (task: Task, nextName: string) =>
        onRenameTask?.(task, nextName),
      onCreateSubtask: (parentTask: Task, title: string) =>
        onCreateSubtask?.(parentTask, title),
      onTransitionStatus: (task: Task, toStatus: string) =>
        onTransitionTaskStatus?.(task, toStatus),
      onChangePriority: (task: Task, priority: number | null) =>
        onChangeTaskPriority?.(task, priority),
      ...(onMoveTask ? { onMoveTask } : {}),
      ...(getTaskOwnerLabel ? { getTaskOwnerLabel } : {}),
      ...(getTaskActions ? { getTaskActions } : {}),
      ...(onTaskAction ? { onTaskAction } : {}),
      ...(externalLinkRules ? { externalLinkRules } : {}),
      ...(onSaveExternalLinkRules ? { onSaveExternalLinkRules } : {}),
      ...(resolveTaskExternalLinks ? { resolveTaskExternalLinks } : {}),
      ...(resolveCandidateExternalLink ? { resolveCandidateExternalLink } : {}),
      ...(onSaveTaskExternalLinks ? { onSaveTaskExternalLinks } : {}),
      ...(actionsColumnConfig ? { actionsColumnConfig } : {}),
      ...(statusColumnConfig ? { statusColumnConfig } : {}),
      visibleColumns: defaultOutlinerColumns,
      dimUnavailable: NEUTRAL_VIEW_OPTIONS.dimUnavailable,
      dimFinalized: dimFinalized ?? NEUTRAL_VIEW_OPTIONS.dimFinalized,
      ownerDisplayMode:
        ownerDisplayMode ?? NEUTRAL_VIEW_OPTIONS.ownerDisplayMode,
      showDescriptions: NEUTRAL_VIEW_OPTIONS.showDescriptions,
      showContextBadge: NEUTRAL_VIEW_OPTIONS.showContextBadge,
      showDependencyBadges: NEUTRAL_VIEW_OPTIONS.showDependencyBadges,
      showSubtaskBadge: NEUTRAL_VIEW_OPTIONS.showSubtaskBadge,
      monochromeBullets: NEUTRAL_VIEW_OPTIONS.monochromeBullets,
      showActionTooltips,
      collapsedTaskIds,
      onToggleCollapseTask: handleToggleCollapseTask,
      onExpandSubtasks: handleExpandSubtasks,
      onCollapseSubtasks: handleCollapseSubtasks,
    }),
    [
      entity.id,
      entity.contextId,
      defaultContextId,
      contextOptions,
      auth.role,
      auth.sub,
      auth.actorId,
      relationships,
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
      getTaskOwnerLabel,
      getTaskActions,
      onTaskAction,
      defaultOutlinerColumns,
      dimFinalized,
      ownerDisplayMode,
      showActionTooltips,
      collapsedTaskIds,
      handleToggleCollapseTask,
      handleExpandSubtasks,
      handleCollapseSubtasks,
      statusColumnConfig,
      resolveCandidateExternalLink,
      externalLinkRules,
      resolveTaskExternalLinks,
      onSaveTaskExternalLinks,
      onSaveExternalLinkRules,
      actionsColumnConfig,
    ],
  );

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
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              {hasSubtasks && (
                <>
                  <Dropdown
                    menu={{
                      items: sortMenuItems,
                      selectedKeys: [sortBy],
                    }}
                    trigger={["click"]}
                    placement="bottomRight"
                  >
                    <button
                      type="button"
                      className="realm-subtle-icon-btn"
                      aria-label="Sort subtasks"
                      title={`Sort subtasks (current: ${sortBy})`}
                      style={{
                        color:
                          sortBy !== "manual"
                            ? "var(--accent)"
                            : "var(--text-3)",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: "var(--fs-caption, 12px)",
                      }}
                    >
                      <ArrowsDownUp size={13} />
                      {sortBy !== "manual" && (
                        <span style={{ fontSize: "var(--fs-caption, 11px)" }}>
                          {sortBy === "priority" ? "Priority" : "Completed"}
                        </span>
                      )}
                    </button>
                  </Dropdown>
                  {allParentTaskIds.length > 0 && (
                    <Tooltip
                      title={
                        allCollapsed
                          ? "Expand all subtasks"
                          : "Collapse all subtasks"
                      }
                      placement="top"
                    >
                      <button
                        type="button"
                        className="realm-subtle-icon-btn"
                        aria-label={
                          allCollapsed ? "Expand all" : "Collapse all"
                        }
                        onClick={handleToggleCollapseAll}
                        style={{
                          color:
                            collapsedTaskIds.size > 0
                              ? "var(--accent)"
                              : "var(--text-3)",
                        }}
                      >
                        <CaretRight
                          size={13}
                          style={{
                            transform: allCollapsed
                              ? "rotate(0deg)"
                              : "rotate(90deg)",
                            transition: "transform 120ms ease",
                          }}
                        />
                      </button>
                    </Tooltip>
                  )}
                </>
              )}
              {hasSubtasks && onCreateSubtask ? (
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
              ) : null}
            </div>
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
        <>
          {activeNodes.length > 0 && (
            <TaskOutlinerTable<Task>
              {...outlinerCommonProps}
              groups={[
                {
                  key: "active-subtasks",
                  label: "Subtasks",
                  nodes: activeNodes,
                },
              ]}
            />
          )}

          {onCreateSubtask && (
            <div
              style={{
                marginTop: 4,
                paddingLeft: "var(--detail-content-indent)",
              }}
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

          {finalizedNodes.length > 0 && (
            <div
              style={{
                marginTop: 6,
                paddingLeft: "var(--detail-content-indent)",
              }}
            >
              <button
                type="button"
                className="realm-subtle-toggle-btn"
                onClick={() => setShowFinalized((prev) => !prev)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  background: "none",
                  border: "none",
                  padding: "4px 8px",
                  borderRadius: 4,
                  cursor: "pointer",
                  fontSize: "var(--fs-caption, 12px)",
                  fontWeight: 500,
                  color: "var(--text-3)",
                  transition: "color 120ms ease, background-color 120ms ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = "var(--text-1)";
                  e.currentTarget.style.backgroundColor =
                    "var(--bg-hover, rgba(255, 255, 255, 0.04))";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = "var(--text-3)";
                  e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                {showFinalized ? (
                  <CaretDown size={12} />
                ) : (
                  <CaretUp size={12} />
                )}
                <span>
                  {showFinalized
                    ? `Hide ${finalizedNodes.length} finalized`
                    : `Show ${finalizedNodes.length} finalized`}
                </span>
              </button>
            </div>
          )}

          {showFinalized && finalizedNodes.length > 0 && (
            <div style={{ marginTop: 4 }}>
              <TaskOutlinerTable<Task>
                {...outlinerCommonProps}
                groups={[
                  {
                    key: "finalized-subtasks",
                    label: "Finalized",
                    nodes: finalizedNodes,
                  },
                ]}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
