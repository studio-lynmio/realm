import {
  type ColumnDef,
  type ExpandedState,
  getCoreRowModel,
  getExpandedRowModel,
  type Row,
  useReactTable,
} from "@tanstack/react-table";
import { App as AntdApp, Dropdown } from "antd";
import { useMemo, useState } from "react";
import {
  type ExternalLinkItemView,
  type ExternalLinkRuleView,
  ExternalLinksControl,
  type ResolvedExternalLinkView,
} from "../ExternalLinksControl";
import type { InlineTaskDraft } from "../InlineTaskComposer";
import { FIELD_ICONS } from "../icons";
import {
  formatScheduleSummary,
  type SchedulePatch,
  SchedulePopover,
} from "../SchedulePopover";
import { PriorityTag, StatusTag } from "../StatusTag";
import {
  buildPriorityMenuItems,
  buildStatusMenuItems,
  buildTaskContextMenu,
} from "./OutlinerMenus";
import { OutlinerRow } from "./OutlinerRow";
import { buildOutlinerNameColumn } from "./outlinerColumns";
import {
  type DropIndicator,
  getOutlinerColumnWidths,
  type OutlinerColumnWidths,
  type OutlinerTaskItem,
  type OutlinerTreeNode,
  type TaskActionDescriptor,
} from "./outlinerTypes";
import { TaskOwnerActionDropdown } from "./TaskOwnerActionDropdown";
import { TaskStatusActionPopover } from "./TaskStatusActionPopover";

export function OutlinerGroupTable<TTask extends OutlinerTaskItem>({
  nodes,
  compact,
  colWidths: propColWidths,
  insetGutter = false,
  dndEnabled,
  dropIndicator,
  getAllowedNextStatuses,
  getTaskActions,
  onTaskAction,
  getStatusStage,
  getTaskAvailability,
  getTaskDependencies,
  groupByMode = "status",
  getTaskContextLabel,
  getTaskContextLabels,
  getTaskOwnerLabel,
  composerVisibleFields,
  composerFieldOptions,
  onChangeComposerFields,
  taskTypeOptions,
  contextOptions,
  onOpenDetail,
  onFocusTask,
  onCopyLink,
  onCopyMarkdownLink,
  onCopyCode,
  onOpenInNewTab,
  onOpenInDrawer,
  onToggleArchive,
  onDeleteTask,
  selectedTaskIds,
  onToggleSelectTask,
  onRenameTask,
  onCreateSubtask,
  onTransitionStatus,
  onChangePriority,
  onUpdateSchedule,
  onMoveTask,
  onConvertTaskToContext,
  subtasksDisplayMode = "expanded",
  dimUnavailable = true,
  showNotes = true,
  showDescriptions,
  showContextBadge = true,
  showDependencyBadges = true,
  showSubtaskBadge = true,
  monochromeBullets = false,
  visibleColumns,
  collapsedTaskIds,
  onToggleCollapseTask,
  onExpandSubtasks,
  onCollapseSubtasks,
  onUpdateDescription,
  externalLinkRules = [],
  onSaveExternalLinkRules,
  resolveTaskExternalLinks,
  resolveCandidateExternalLink,
  onSaveTaskExternalLinks,
  showActionTooltips,
}: {
  nodes: readonly OutlinerTreeNode<TTask>[];
  compact: boolean;
  insetGutter?: boolean;
  dndEnabled: boolean;
  dropIndicator: DropIndicator | null;
  getAllowedNextStatuses?: ((task: TTask) => readonly string[]) | undefined;
  getTaskActions?:
    | ((task: TTask) => readonly TaskActionDescriptor[])
    | undefined;
  onTaskAction?: ((task: TTask, actionKey: string) => void) | undefined;
  getStatusStage?:
    | ((status: string) => { key: string; label: string })
    | undefined;
  getTaskAvailability?:
    | ((
        task: TTask,
      ) => "available" | "deferred" | "blocked" | "paused" | "closed")
    | undefined;
  getTaskDependencies?:
    | ((task: TTask) => { waitingOn: string[]; blocking: string[] })
    | undefined;
  groupByMode?: "status" | "stage" | "priority" | "context" | "none";
  getTaskOwnerLabel?: ((task: TTask) => string | null) | undefined;
  getTaskContextLabel?: ((task: TTask) => string | null) | undefined;
  getTaskContextLabels?: ((task: TTask) => readonly string[]) | undefined;
  composerVisibleFields: readonly string[];
  composerFieldOptions: ReadonlyArray<{ key: string; label: string }>;
  onChangeComposerFields?: ((keys: string[]) => void) | undefined;
  taskTypeOptions?: readonly string[] | undefined;
  contextOptions?: ReadonlyArray<{ id: string; label: string }> | undefined;
  onOpenDetail: (task: TTask) => void;
  onFocusTask: (task: TTask) => void;
  onCopyLink?: ((task: TTask) => void) | undefined;
  onCopyMarkdownLink?: ((task: TTask) => void) | undefined;
  onCopyCode?: ((task: TTask) => void) | undefined;
  onOpenInNewTab?: ((task: TTask) => void) | undefined;
  onOpenInDrawer?: ((task: TTask) => void) | undefined;
  onToggleArchive?: ((task: TTask) => Promise<void> | void) | undefined;
  onDeleteTask?: ((task: TTask) => Promise<void> | void) | undefined;
  selectedTaskIds?: ReadonlySet<string> | undefined;
  onToggleSelectTask?: ((task: TTask) => void) | undefined;
  onRenameTask: (task: TTask, nextName: string) => Promise<void> | void;
  onCreateSubtask: (
    parentTask: TTask,
    title: string,
    draft?: InlineTaskDraft,
  ) => Promise<void> | void;
  onTransitionStatus: (task: TTask, toStatus: string) => Promise<void> | void;
  onChangePriority: (task: TTask, priority: string) => Promise<void> | void;
  onUpdateSchedule?:
    | ((task: TTask, patch: SchedulePatch) => Promise<void> | void)
    | undefined;
  onMoveTask?:
    | ((
        taskId: string,
        newParentTaskId: string | null,
        sortOrder: number,
      ) => Promise<void> | void)
    | undefined;
  onConvertTaskToContext?:
    | ((task: TTask, contextType: string) => Promise<void> | void)
    | undefined;
  subtasksDisplayMode?: "expanded" | "collapsed" | undefined;
  dimUnavailable?: boolean | undefined;
  showNotes?: boolean | undefined;
  showDescriptions?: boolean | undefined;
  showContextBadge?: boolean | undefined;
  showDependencyBadges?: boolean | undefined;
  showSubtaskBadge?: boolean | undefined;
  monochromeBullets?: boolean | undefined;
  visibleColumns?: readonly string[] | undefined;
  collapsedTaskIds?: ReadonlySet<string> | undefined;
  onToggleCollapseTask?:
    | ((taskId: string, recursive?: boolean) => void)
    | undefined;
  onExpandSubtasks?: ((taskId: string) => void) | undefined;
  onCollapseSubtasks?: ((taskId: string) => void) | undefined;
  onUpdateDescription?:
    | ((task: TTask, nextDescription: string) => Promise<void> | void)
    | undefined;
  externalLinkRules?: readonly ExternalLinkRuleView[] | undefined;
  onSaveExternalLinkRules?:
    | ((nextRules: ExternalLinkRuleView[]) => void)
    | undefined;
  resolveTaskExternalLinks?:
    | ((task: TTask) => readonly ResolvedExternalLinkView[])
    | undefined;
  resolveCandidateExternalLink?:
    | ((url: string) => ResolvedExternalLinkView | null)
    | undefined;
  onSaveTaskExternalLinks?:
    | ((task: TTask, nextLinks: ExternalLinkItemView[]) => Promise<void> | void)
    | undefined;
  showActionTooltips?: boolean | undefined;
  colWidths?: OutlinerColumnWidths | undefined;
}) {
  const { modal, message } = AntdApp.useApp();
  const isColVisible = (colId: string) => {
    if (!visibleColumns) return true;
    return visibleColumns.includes(colId);
  };

  const expanded = useMemo<ExpandedState>(() => {
    if (!collapsedTaskIds) {
      return subtasksDisplayMode === "collapsed" ? {} : true;
    }
    const collapsed = collapsedTaskIds;
    const exp: Record<string, boolean> = {};
    function walk(items: readonly OutlinerTreeNode<TTask>[]) {
      for (const item of items) {
        if (item.subRows && item.subRows.length > 0) {
          exp[item.task.id] = !collapsed.has(item.task.id);
          walk(item.subRows);
        }
      }
    }
    walk(nodes);
    return exp;
  }, [collapsedTaskIds, subtasksDisplayMode, nodes]);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingNoteRowId, setEditingNoteRowId] = useState<string | null>(null);
  const [editingNoteValue, setEditingNoteValue] = useState("");
  const [editingNoteCaretOffset, setEditingNoteCaretOffset] = useState<
    number | null
  >(null);
  const [addingUnderId, setAddingUnderId] = useState<string | null>(null);

  const data = useMemo(() => [...nodes], [nodes]);
  const indentPx = compact ? 16 : 20;

  const buildTaskMenu = useMemo(
    () => (row: Row<OutlinerTreeNode<TTask>>) =>
      buildTaskContextMenu({
        row,
        modal,
        getAllowedNextStatuses,
        onCopyMarkdownLink,
        onStartRename: (task) => {
          setEditingRowId(task.id);
          setEditingName(task.name);
        },
        onStartAddSubtask: (targetRow) => {
          setAddingUnderId(targetRow.original.task.id);
          if (!targetRow.getIsExpanded() && targetRow.getCanExpand()) {
            targetRow.toggleExpanded(true);
          }
        },
        onFocusTask,
        onOpenInDrawer,
        onTransitionStatus,
        onChangePriority,
        onMoveTask,
        onToggleArchive,
        onDeleteTask,
        onConvertTaskToContext,
        onExpandSubtasks: onExpandSubtasks
          ? (task) => onExpandSubtasks(task.id)
          : undefined,
        onCollapseSubtasks: onCollapseSubtasks
          ? (task) => onCollapseSubtasks(task.id)
          : undefined,
      }),
    [
      getAllowedNextStatuses,
      modal,
      onChangePriority,
      onCollapseSubtasks,
      onConvertTaskToContext,
      onCopyMarkdownLink,
      onDeleteTask,
      onExpandSubtasks,
      onFocusTask,
      onMoveTask,
      onOpenInDrawer,
      onToggleArchive,
      onTransitionStatus,
    ],
  );

  const columns = useMemo<ColumnDef<OutlinerTreeNode<TTask>>[]>(
    () => [
      buildOutlinerNameColumn({
        compact,
        indentPx,
        insetGutter,
        dndEnabled,
        addingUnderId,
        setAddingUnderId,
        editingRowId,
        setEditingRowId,
        editingName,
        setEditingName,
        showNotes:
          showDescriptions !== undefined ? showDescriptions : showNotes,
        editingNoteRowId,
        setEditingNoteRowId,
        editingNoteValue,
        setEditingNoteValue,
        editingNoteCaretOffset,
        setEditingNoteCaretOffset,
        onUpdateDescription,
        getTaskAvailability,
        getTaskDependencies,
        groupByMode,
        getTaskContextLabel,
        getTaskContextLabels,
        dimUnavailable,
        showContextBadge,
        showDependencyBadges,
        showSubtaskBadge,
        monochromeBullets,
        onToggleCollapseTask,
        selectedTaskIds,
        onToggleSelectTask,
        onOpenDetail,
        onFocusTask,
        onCopyLink,
        onRenameTask,
      }),
      {
        id: "owner",
        header: "Owner",
        cell: ({ row }) => {
          const task = row.original.task;
          const actions = getTaskActions ? getTaskActions(task) : [];
          const ownerLabel = getTaskOwnerLabel ? getTaskOwnerLabel(task) : null;
          return (
            <TaskOwnerActionDropdown
              ownerLabel={ownerLabel}
              actions={actions}
              onActionSelect={(actionKey) => onTaskAction?.(task, actionKey)}
              showActionTooltips={showActionTooltips}
            />
          );
        },
      },
      {
        id: "status",
        header: "Status",
        cell: ({ row }) => {
          const task = row.original.task;
          if (getTaskActions && onTaskAction) {
            const actions = getTaskActions(task);
            return (
              <TaskStatusActionPopover
                status={task.status}
                actions={actions}
                onActionSelect={(actionKey) => onTaskAction(task, actionKey)}
                hideProtocolError={true}
                allowedScopes={["status"]}
                faultName={task.faultName}
                faultData={task.faultData}
                showActionTooltips={showActionTooltips}
              />
            );
          }
          const nextStatuses = getAllowedNextStatuses
            ? getAllowedNextStatuses(task)
            : [];
          if (nextStatuses.length === 0) {
            return <StatusTag status={task.status} />;
          }
          const menuItems = buildStatusMenuItems(
            task.status,
            nextStatuses,
            getStatusStage,
          );
          return (
            <Dropdown
              trigger={["click"]}
              menu={{
                items: menuItems,
                onClick: ({ key }) => {
                  if (key !== task.status) {
                    void onTransitionStatus(task, key);
                  }
                },
              }}
            >
              <button type="button" className="realm-cell-trigger">
                <StatusTag status={task.status} />
              </button>
            </Dropdown>
          );
        },
      },
      {
        id: "priority",
        header: "Priority",
        cell: ({ row }) => {
          const task = row.original.task;
          return (
            <Dropdown
              trigger={["click"]}
              menu={{
                items: buildPriorityMenuItems(task.priority),
                onClick: ({ key }) => {
                  if (key !== task.priority) {
                    void onChangePriority(task, key);
                  }
                },
              }}
            >
              <button type="button" className="realm-cell-trigger">
                <PriorityTag priority={task.priority} />
              </button>
            </Dropdown>
          );
        },
      },
      {
        id: "dates",
        header: "Dates",
        cell: ({ row }) => {
          const task = row.original.task;
          const scheduleVal = {
            deferUntil: task.deferUntil ?? null,
            plannedAt: task.plannedAt ?? null,
            dueAt: task.dueAt ?? null,
            estimatedHours: task.estimatedHours ?? null,
          };
          const summary = formatScheduleSummary(scheduleVal);
          const trigger = (
            <button
              type="button"
              aria-label={`Schedule ${task.code}`}
              className="realm-cell-trigger"
              onClick={(e) => e.stopPropagation()}
            >
              {summary.text ? (
                <span
                  style={{
                    fontSize: "var(--fs-control)",
                    color: summary.overdue ? "#f87171" : "var(--text-2)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {summary.text}
                </span>
              ) : (
                <FIELD_ICONS.dates size={14} color="var(--text-5)" />
              )}
            </button>
          );
          if (!onUpdateSchedule) {
            return trigger;
          }
          return (
            <SchedulePopover
              value={scheduleVal}
              placement="bottomRight"
              onChange={(patch) => onUpdateSchedule(task, patch)}
            >
              {trigger}
            </SchedulePopover>
          );
        },
      },
      ...(!compact
        ? ([
            {
              id: "source",
              header: "Source",
              cell: ({ row }) => {
                const task = row.original.task;
                const resolved = resolveTaskExternalLinks
                  ? resolveTaskExternalLinks(task)
                  : [];
                return (
                  <ExternalLinksControl
                    variant="cell"
                    rawLinks={task.externalLinks ?? []}
                    resolvedLinks={resolved}
                    rules={externalLinkRules}
                    editable={Boolean(onSaveTaskExternalLinks)}
                    onSaveLinks={(nextLinks) =>
                      onSaveTaskExternalLinks
                        ? onSaveTaskExternalLinks(task, nextLinks)
                        : undefined
                    }
                    {...(onSaveExternalLinkRules
                      ? { onSaveRules: onSaveExternalLinkRules }
                      : {})}
                    {...(resolveCandidateExternalLink
                      ? { resolveCandidateLink: resolveCandidateExternalLink }
                      : {})}
                    onNotifySuccess={(msg) => void message.success(msg)}
                  />
                );
              },
            },
          ] satisfies ColumnDef<OutlinerTreeNode<TTask>>[])
        : []),
    ],
    [
      compact,
      indentPx,
      dndEnabled,
      addingUnderId,
      editingRowId,
      editingName,
      showNotes,
      showDescriptions,
      editingNoteRowId,
      editingNoteValue,
      editingNoteCaretOffset,
      onUpdateDescription,
      getAllowedNextStatuses,
      getStatusStage,
      getTaskAvailability,
      getTaskDependencies,
      groupByMode,
      getTaskContextLabel,
      getTaskContextLabels,
      dimUnavailable,
      showContextBadge,
      showDependencyBadges,
      showSubtaskBadge,
      onToggleCollapseTask,
      onOpenDetail,
      onFocusTask,
      onCopyLink,
      onRenameTask,
      onTransitionStatus,
      onChangePriority,
      onUpdateSchedule,
      externalLinkRules,
      onSaveExternalLinkRules,
      resolveTaskExternalLinks,
      resolveCandidateExternalLink,
      onSaveTaskExternalLinks,
      message,
      selectedTaskIds,
      onToggleSelectTask,
      insetGutter,
      monochromeBullets,
      getTaskActions,
      onTaskAction,
      getTaskOwnerLabel,
      showActionTooltips,
    ],
  );

  const filteredColumns = useMemo(() => {
    if (!visibleColumns) return columns;
    return columns.filter(
      (col) => col.id === "name" || (col.id && visibleColumns.includes(col.id)),
    );
  }, [columns, visibleColumns]);

  const table = useReactTable({
    data,
    columns: filteredColumns,
    state: { expanded },
    getRowId: (row) => row.task.id,
    getSubRows: (row) => row.subRows,
    getCoreRowModel: getCoreRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
  });

  const submitQuickSubtask = async (
    parentTask: TTask,
    draft: InlineTaskDraft,
  ) => {
    try {
      await onCreateSubtask(parentTask, draft.title, draft);
    } finally {
      setAddingUnderId(null);
    }
  };

  const colWidths = propColWidths ?? getOutlinerColumnWidths(compact);

  return (
    <table
      style={{
        width: "100%",
        borderCollapse: "collapse",
        tableLayout: "fixed",
      }}
    >
      <colgroup>
        <col />
        {isColVisible("status") && <col style={{ width: colWidths.status }} />}
        {isColVisible("owner") && <col style={{ width: colWidths.owner }} />}
        {isColVisible("priority") && (
          <col style={{ width: colWidths.priority }} />
        )}
        {isColVisible("dates") && <col style={{ width: colWidths.dates }} />}
        {!compact && isColVisible("source") && (
          <col style={{ width: colWidths.source }} />
        )}
      </colgroup>
      <tbody>
        {table.getRowModel().rows.map((row) => {
          const task = row.original.task;
          const dropZone =
            dropIndicator?.targetTaskId === task.id ? dropIndicator.zone : null;
          return (
            <OutlinerRow
              key={row.id}
              row={row}
              compact={compact}
              dropZone={dropZone}
              addingUnderId={addingUnderId}
              isEditing={
                editingRowId === task.id || editingNoteRowId === task.id
              }
              composerVisibleFields={composerVisibleFields}
              composerFieldOptions={composerFieldOptions}
              onChangeComposerFields={onChangeComposerFields}
              taskTypeOptions={taskTypeOptions}
              contextOptions={contextOptions}
              contextMenu={buildTaskMenu(row)}
              contextTopActions={[
                ...(onCopyLink
                  ? [
                      {
                        key: "copy-link",
                        label: "Copy link",
                        onClick: () => onCopyLink(task),
                      },
                    ]
                  : []),
                ...(onCopyCode
                  ? [
                      {
                        key: "copy-code",
                        label: "Copy ID",
                        onClick: () => onCopyCode(task),
                      },
                    ]
                  : []),
                ...(onOpenInNewTab
                  ? [
                      {
                        key: "open-new-tab",
                        label: "New tab",
                        onClick: () => onOpenInNewTab(task),
                      },
                    ]
                  : []),
              ]}
              onOpenDetail={onOpenDetail}
              onSubmitQuickSubtask={submitQuickSubtask}
              onCancelQuickSubtask={() => setAddingUnderId(null)}
            />
          );
        })}
      </tbody>
    </table>
  );
}
