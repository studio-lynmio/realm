import {
  type ColumnDef,
  type ColumnOrderState,
  type ColumnPinningState,
  type ColumnSizingState,
  type ExpandedState,
  getCoreRowModel,
  getExpandedRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type OnChangeFn,
  type Row,
  type RowSelectionState,
  type SortingState,
  useReactTable,
  type VisibilityState,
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
import type {
  ActionsColumnConfig,
  StatusColumnConfig,
} from "../topbar/ColumnConfigPopover";
import { ActionSplitButton } from "./ActionSplitButton";
import {
  buildPriorityMenuItems,
  buildStatusMenuItems,
  buildTaskContextMenu,
} from "./OutlinerMenus";
import { OutlinerRow } from "./OutlinerRow";
import { resolveOutlinerActionRouting } from "./outlinerActionRouting";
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
import {
  compareDates,
  compareEstimate,
  compareOwner,
  comparePriority,
  compareTaskStatus,
} from "./useOutlinerTableState";

export function OutlinerGroupTable<TTask extends OutlinerTaskItem>({
  nodes,
  compact,
  tableMinWidth,
  actionsColumnConfig,
  statusColumnConfig,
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
  dimFinalized,
  ownerDisplayMode,
  showDescriptions = true,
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
  columnVisibility,
  columnOrder,
  columnSizing,
  columnPinning,
  sorting,
  globalFilter,
  rowSelection,
  onRowSelectionChange,
  onSortingChange,
  onSelectRow,
}: {
  nodes: readonly OutlinerTreeNode<TTask>[];
  compact: boolean;
  tableMinWidth?: number | undefined;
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
      ) => "available" | "deferred" | "blocked" | "suspended" | "final")
    | undefined;
  getTaskDependencies?:
    | ((task: TTask) => { waitingOn: string[]; blocking: string[] })
    | undefined;
  groupByMode?:
    | "status"
    | "lifecyclePhase"
    | "stage"
    | "priority"
    | "context"
    | "none";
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
  onChangePriority: (
    task: TTask,
    priority: number | null,
  ) => Promise<void> | void;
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
  dimFinalized?: boolean | undefined;
  ownerDisplayMode?: "avatar_only" | "avatar_name" | undefined;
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
  actionsColumnConfig?: ActionsColumnConfig | undefined;
  statusColumnConfig?: StatusColumnConfig | undefined;
  colWidths?: OutlinerColumnWidths | undefined;
  columnVisibility?: VisibilityState | undefined;
  columnOrder?: ColumnOrderState | undefined;
  columnSizing?: ColumnSizingState | undefined;
  columnPinning?: ColumnPinningState | undefined;
  sorting?: SortingState | undefined;
  globalFilter?: string | undefined;
  rowSelection?: RowSelectionState | undefined;
  onRowSelectionChange?: OnChangeFn<RowSelectionState> | undefined;
  onSortingChange?: OnChangeFn<SortingState> | undefined;
  onSelectRow?: ((task: TTask, shiftKey?: boolean) => void) | undefined;
}) {
  const { modal, message } = AntdApp.useApp();
  const isOwnerHidden = columnVisibility
    ? columnVisibility.owner === false
    : visibleColumns
      ? !visibleColumns.includes("owner")
      : false;

  const isStatusHidden = columnVisibility
    ? columnVisibility.status === false
    : visibleColumns
      ? !visibleColumns.includes("status")
      : false;

  const visibleColumnSet = useMemo(() => {
    const allCols = [
      "owner",
      "status",
      "source",
      "priority",
      "dates",
      "actions",
    ];
    if (columnVisibility) {
      return new Set(allCols.filter((c) => columnVisibility[c] !== false));
    }
    if (visibleColumns) {
      return new Set(visibleColumns);
    }
    return new Set(["owner", "status", "priority", "dates", "actions"]);
  }, [columnVisibility, visibleColumns]);

  const routingPlan = useMemo(
    () =>
      resolveOutlinerActionRouting({
        visibleColumns: visibleColumnSet,
        actionsColumnConfig: actionsColumnConfig ?? {
          includeHumanTaskOps: true,
          includeAssignmentOps: true,
          includeSourceOps: true,
          hideWhenColumnVisible: true,
          ownerOpsScope: "auto",
          displayStyle: "split",
        },
        statusColumnConfig: statusColumnConfig ?? {
          ownerOpsScope: "auto",
        },
        capabilities: {
          hasTaskActions: Boolean(getTaskActions && onTaskAction),
          hasSourceActions: Boolean(
            resolveTaskExternalLinks && onSaveTaskExternalLinks,
          ),
        },
      }),
    [
      visibleColumnSet,
      actionsColumnConfig,
      statusColumnConfig,
      getTaskActions,
      onTaskAction,
      resolveTaskExternalLinks,
      onSaveTaskExternalLinks,
    ],
  );

  const expanded = useMemo<ExpandedState>(() => {
    if (globalFilter && globalFilter.trim().length > 0) {
      return true;
    }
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
  }, [collapsedTaskIds, subtasksDisplayMode, nodes, globalFilter]);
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
        setEditingNoteRowId,
        setEditingNoteValue,
        setEditingNoteCaretOffset,
        onUpdateDescription,
        getTaskAvailability,
        getTaskDependencies,
        groupByMode,
        getTaskContextLabel,
        getTaskContextLabels,
        dimUnavailable,
        dimFinalized,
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
        ownerDisplayMode,
        isOwnerHidden,
        isStatusHidden,
        isRowSelected: rowSelection
          ? (id) => Boolean(rowSelection[id])
          : undefined,
        onSelectRow,
        getTaskActions,
        onTaskAction,
        showActionTooltips,
      }),
      {
        id: "actions",
        header: "More Actions",
        cell: ({ row }) => {
          const task = row.original.task;
          const actions = getTaskActions ? getTaskActions(task) : [];
          const resolved = resolveTaskExternalLinks
            ? resolveTaskExternalLinks(task)
            : [];

          return (
            <div
              style={{
                minHeight: compact ? 36 : 42,
                display: "flex",
                alignItems: "center",
                maxWidth: "100%",
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              <ActionSplitButton
                status={task.status}
                actions={actions}
                onActionSelect={(actionKey) => onTaskAction?.(task, actionKey)}
                routingActionsCol={routingPlan.actionsCol}
                faultName={task.faultName}
                faultData={task.faultData}
                showActionTooltips={showActionTooltips}
                compact={compact}
                displayStyle={routingPlan.actionsCol.displayStyle}
                rawLinks={task.externalLinks ?? []}
                resolvedLinks={resolved}
                externalLinkRules={externalLinkRules}
                editable={Boolean(onSaveTaskExternalLinks)}
                {...(onSaveTaskExternalLinks
                  ? {
                      onSaveLinks: (nextLinks) =>
                        onSaveTaskExternalLinks(task, nextLinks),
                    }
                  : {})}
                {...(onSaveExternalLinkRules
                  ? { onSaveRules: onSaveExternalLinkRules }
                  : {})}
                {...(resolveCandidateExternalLink
                  ? { resolveCandidateLink: resolveCandidateExternalLink }
                  : {})}
                onNotifySuccess={(msg) => void message.success(msg)}
              />
            </div>
          );
        },
      },
      {
        id: "owner",
        header: "Owner",
        sortingFn: (rowA, rowB) =>
          compareOwner(
            getTaskOwnerLabel?.(rowA.original.task),
            getTaskOwnerLabel?.(rowB.original.task),
          ),
        cell: ({ row }) => {
          const task = row.original.task;
          const actions = getTaskActions ? getTaskActions(task) : [];
          const ownerLabel = getTaskOwnerLabel ? getTaskOwnerLabel(task) : null;
          return (
            <div
              style={{
                maxWidth: "100%",
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              <TaskOwnerActionDropdown
                ownerLabel={ownerLabel}
                actions={actions}
                compact={compact}
                onActionSelect={(actionKey) => onTaskAction?.(task, actionKey)}
                showActionTooltips={showActionTooltips}
                displayMode={ownerDisplayMode ?? "avatar_only"}
              />
            </div>
          );
        },
      },
      {
        id: "status",
        header: "Status",
        sortingFn: (rowA, rowB) =>
          compareTaskStatus(
            rowA.original.task.status,
            rowB.original.task.status,
          ),
        cell: ({ row }) => {
          const task = row.original.task;
          const allowedScopes: ("status" | "owner")[] = routingPlan.statusCol
            .assignmentOps
            ? ["status", "owner"]
            : ["status"];

          if (getTaskActions && onTaskAction) {
            const actions = getTaskActions(task);
            return (
              <div
                style={{
                  maxWidth: "100%",
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                <TaskStatusActionPopover
                  status={task.status}
                  actions={actions}
                  onActionSelect={(actionKey) => onTaskAction(task, actionKey)}
                  allowedScopes={allowedScopes}
                  triggerMode="status"
                  faultName={task.faultName}
                  faultData={task.faultData}
                  showActionTooltips={showActionTooltips}
                />
              </div>
            );
          }
          const nextStatuses = getAllowedNextStatuses
            ? getAllowedNextStatuses(task)
            : [];
          if (nextStatuses.length === 0) {
            return (
              <div
                style={{
                  maxWidth: "100%",
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                <StatusTag status={task.status} />
              </div>
            );
          }
          const menuItems = buildStatusMenuItems(
            task.status,
            nextStatuses,
            getStatusStage,
          );
          return (
            <div
              style={{
                maxWidth: "100%",
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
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
            </div>
          );
        },
      },
      {
        id: "priority",
        header: "Priority",
        sortingFn: (rowA, rowB) =>
          comparePriority(
            rowA.original.task.priority,
            rowB.original.task.priority,
          ),
        cell: ({ row }) => {
          const task = row.original.task;
          return (
            <div
              style={{
                maxWidth: "100%",
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              <Dropdown
                trigger={["click"]}
                menu={{
                  items: buildPriorityMenuItems(task.priority),
                  onClick: ({ key }) => {
                    const next = key === "none" ? null : Number(key);
                    if (next !== task.priority) {
                      void onChangePriority(task, next);
                    }
                  },
                }}
              >
                <button type="button" className="realm-cell-trigger">
                  <PriorityTag priority={task.priority} />
                </button>
              </Dropdown>
            </div>
          );
        },
      },
      {
        id: "dates",
        header: "Dates",
        sortingFn: (rowA, rowB) => {
          const dateA =
            rowA.original.task.dueAt ??
            rowA.original.task.plannedAt ??
            rowA.original.task.deferUntil ??
            null;
          const dateB =
            rowB.original.task.dueAt ??
            rowB.original.task.plannedAt ??
            rowB.original.task.deferUntil ??
            null;
          return compareDates(dateA, dateB);
        },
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
              style={{
                maxWidth: "100%",
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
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
          return (
            <div
              style={{
                maxWidth: "100%",
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {!onUpdateSchedule ? (
                trigger
              ) : (
                <SchedulePopover
                  value={scheduleVal}
                  placement="bottomRight"
                  onChange={(patch) => onUpdateSchedule(task, patch)}
                >
                  {trigger}
                </SchedulePopover>
              )}
            </div>
          );
        },
      },
      {
        id: "estimate",
        header: "Estimate",
        sortingFn: (rowA, rowB) =>
          compareEstimate(
            rowA.original.task.estimatedHours,
            rowB.original.task.estimatedHours,
          ),
        cell: ({ row }) => {
          const est = row.original.task.estimatedHours;
          return (
            <div
              style={{
                minHeight: compact ? 36 : 42,
                display: "flex",
                alignItems: "center",
                maxWidth: "100%",
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                fontSize: "var(--fs-control)",
                color: est ? "var(--text-2)" : "var(--text-5)",
              }}
            >
              {est !== null && est !== undefined ? `${est}h` : "—"}
            </div>
          );
        },
      },
      {
        id: "source",
        header: "Source",
        cell: ({ row }) => {
          const task = row.original.task;
          const resolved = resolveTaskExternalLinks
            ? resolveTaskExternalLinks(task)
            : [];
          return (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                minHeight: compact ? 36 : 42,
                padding: "0 4px",
                maxWidth: "100%",
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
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
            </div>
          );
        },
      },
    ],
    [
      compact,
      indentPx,
      dndEnabled,
      addingUnderId,
      editingRowId,
      editingName,
      onUpdateDescription,
      getAllowedNextStatuses,
      getStatusStage,
      getTaskAvailability,
      getTaskDependencies,
      groupByMode,
      getTaskContextLabel,
      getTaskContextLabels,
      dimUnavailable,
      dimFinalized,
      ownerDisplayMode,
      rowSelection,
      onSelectRow,
      routingPlan,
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
      isOwnerHidden,
      isStatusHidden,
    ],
  );

  const table = useReactTable({
    data,
    columns,
    state: {
      expanded,
      ...(columnVisibility ? { columnVisibility } : {}),
      ...(columnOrder ? { columnOrder } : {}),
      ...(columnSizing ? { columnSizing } : {}),
      ...(columnPinning ? { columnPinning } : {}),
      ...(sorting ? { sorting } : {}),
      ...(globalFilter !== undefined ? { globalFilter } : {}),
      ...(rowSelection ? { rowSelection } : {}),
    },
    ...(onRowSelectionChange ? { onRowSelectionChange } : {}),
    ...(onSortingChange ? { onSortingChange } : {}),
    enableRowSelection: true,
    enableSubRowSelection: false,
    getRowId: (row) => row.task.id,
    getSubRows: (row) => row.subRows,
    getCoreRowModel: getCoreRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    filterFromLeafRows: true,
    globalFilterFn: (row, _columnId, filterValue: string) => {
      if (!filterValue) return true;
      const q = filterValue.toLowerCase().trim();
      if (!q) return true;
      const task = row.original.task;
      const ownerLabel = getTaskOwnerLabel ? getTaskOwnerLabel(task) : null;
      const ctxLabel = getTaskContextLabel ? getTaskContextLabel(task) : null;
      const ctxLabels = getTaskContextLabels ? getTaskContextLabels(task) : [];

      if (task.code?.toLowerCase().includes(q)) return true;
      if (task.name?.toLowerCase().includes(q)) return true;
      if (task.description?.toLowerCase().includes(q)) return true;
      if (task.faultName?.toLowerCase().includes(q)) return true;
      if (ownerLabel?.toLowerCase().includes(q)) return true;
      if (ctxLabel?.toLowerCase().includes(q)) return true;
      for (const cl of ctxLabels) {
        if (cl.toLowerCase().includes(q)) return true;
      }
      return false;
    },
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
  const visibleLeafColumns = table.getVisibleLeafColumns();

  return (
    <table
      style={{
        width: "100%",
        borderCollapse: "collapse",
        tableLayout: "fixed",
        ...(tableMinWidth ? { minWidth: tableMinWidth } : {}),
      }}
    >
      <colgroup>
        {visibleLeafColumns.map((col) => {
          const sizingWidth = columnSizing?.[col.id];
          const defaultWidth = (colWidths as unknown as Record<string, number>)[
            col.id
          ];
          const width = sizingWidth ?? defaultWidth;
          return (
            <col
              key={col.id}
              style={{
                width: col.id === "name" ? undefined : (width ?? 100),
              }}
            />
          );
        })}
      </colgroup>
      <tbody>
        {table.getRowModel().rows.map((row) => {
          const task = row.original.task;
          const dropZone =
            dropIndicator?.targetTaskId === task.id ? dropIndicator.zone : null;
          const hasGutter = Boolean(
            dndEnabled || onToggleSelectTask || onSelectRow,
          );
          return (
            <OutlinerRow
              key={row.id}
              row={row}
              compact={compact}
              insetGutter={insetGutter}
              dropZone={dropZone}
              addingUnderId={addingUnderId}
              isEditing={
                editingRowId === task.id || editingNoteRowId === task.id
              }
              showDescriptions={showDescriptions}
              hasGutter={hasGutter}
              isEditingNote={editingNoteRowId === task.id}
              editingNoteValue={editingNoteValue}
              editingNoteCaretOffset={editingNoteCaretOffset}
              canEditDescription={Boolean(onUpdateDescription)}
              onStartEditNote={(targetTask, caretOffset) => {
                setEditingNoteCaretOffset(caretOffset);
                setEditingNoteRowId(targetTask.id);
                setEditingNoteValue(targetTask.description ?? "");
              }}
              onChangeEditingNoteValue={setEditingNoteValue}
              onCommitEditNote={(targetTask) => {
                const nextDesc = editingNoteValue.trim();
                setEditingNoteRowId(null);
                setEditingNoteCaretOffset(null);
                if (nextDesc !== (targetTask.description ?? "").trim()) {
                  void onUpdateDescription?.(targetTask, nextDesc);
                }
              }}
              onCancelEditNote={() => {
                setEditingNoteRowId(null);
                setEditingNoteCaretOffset(null);
              }}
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
