import {
  type ColumnDef,
  type ExpandedState,
  getCoreRowModel,
  getExpandedRowModel,
  type Row,
  useReactTable,
} from "@tanstack/react-table";
import { App as AntdApp, Dropdown } from "antd";
import { useEffect, useMemo, useState } from "react";
import type {
  ExternalLinkItemView,
  ResolvedExternalLinkView,
} from "../ExternalLinksControl";
import type { InlineTaskDraft } from "../InlineTaskComposer";
import {
  FIELD_ICONS,
  IconChevronDown,
  IconCopyLink,
  IconPopOut,
} from "../icons";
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
  OUTLINER_GUTTER_WIDTH,
  type OutlinerTaskItem,
  type OutlinerTreeNode,
} from "./outlinerTypes";

export function OutlinerGroupTable<TTask extends OutlinerTaskItem>({
  nodes,
  compact,
  dndEnabled,
  dropIndicator,
  getAllowedNextStatuses,
  getStatusStage,
  getTaskAvailability,
  getTaskDependencies,
  composerVisibleFields,
  composerFieldOptions,
  onChangeComposerFields,
  taskTypeOptions,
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
  subtasksDisplayMode = "expanded",
  dimUnavailable = true,
  resolveTaskExternalLinks,
  onSaveTaskExternalLinks,
}: {
  nodes: readonly OutlinerTreeNode<TTask>[];
  compact: boolean;
  dndEnabled: boolean;
  dropIndicator: DropIndicator | null;
  getAllowedNextStatuses?: ((task: TTask) => readonly string[]) | undefined;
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
  composerVisibleFields: readonly string[];
  composerFieldOptions: ReadonlyArray<{ key: string; label: string }>;
  onChangeComposerFields?: ((keys: string[]) => void) | undefined;
  taskTypeOptions?: readonly string[] | undefined;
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
  subtasksDisplayMode?: "expanded" | "collapsed";
  dimUnavailable?: boolean;
  resolveTaskExternalLinks?:
    | ((task: TTask) => readonly ResolvedExternalLinkView[])
    | undefined;
  onSaveTaskExternalLinks?:
    | ((task: TTask, nextLinks: ExternalLinkItemView[]) => Promise<void> | void)
    | undefined;
}) {
  const { modal } = AntdApp.useApp();
  const [expanded, setExpanded] = useState<ExpandedState>(
    subtasksDisplayMode === "collapsed" ? {} : true,
  );
  useEffect(() => {
    setExpanded(subtasksDisplayMode === "collapsed" ? {} : true);
  }, [subtasksDisplayMode]);
  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null);
  const [openScheduleTaskId, setOpenScheduleTaskId] = useState<string | null>(
    null,
  );
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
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
      }),
    [
      getAllowedNextStatuses,
      modal,
      onChangePriority,
      onCopyMarkdownLink,
      onDeleteTask,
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
        dndEnabled,
        hoveredRowId,
        addingUnderId,
        setAddingUnderId,
        editingRowId,
        setEditingRowId,
        editingName,
        setEditingName,
        getTaskAvailability,
        getTaskDependencies,
        dimUnavailable,
        selectedTaskIds,
        onToggleSelectTask,
        onOpenDetail,
        onFocusTask,
        onCopyLink,
        onRenameTask,
      }),
      {
        id: "status",
        header: "Status",
        cell: ({ row }) => {
          const task = row.original.task;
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
              open={openScheduleTaskId === task.id}
              onOpenChange={(next) =>
                setOpenScheduleTaskId(next ? task.id : null)
              }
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
                if (resolved.length === 1 && resolved[0]) {
                  const link = resolved[0];
                  return (
                    <a
                      href={link.href}
                      {...(link.isCustomScheme
                        ? {}
                        : { target: "_blank", rel: "noopener noreferrer" })}
                      className="realm-cell-trigger"
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        gap: 5,
                        textDecoration: "none",
                        color: "var(--text-2)",
                        fontSize: "var(--fs-pill)",
                        fontWeight: 500,
                      }}
                    >
                      <IconPopOut size={13} />
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {link.displayLabel}
                      </span>
                    </a>
                  );
                }
                if (resolved.length >= 2) {
                  return (
                    <Dropdown
                      trigger={["click"]}
                      menu={{
                        items: resolved.map((link) => ({
                          key: link.id,
                          icon: <IconPopOut size={14} />,
                          label: (
                            <a
                              href={link.href}
                              {...(link.isCustomScheme
                                ? {}
                                : {
                                    target: "_blank",
                                    rel: "noopener noreferrer",
                                  })}
                              style={{
                                color: "inherit",
                                textDecoration: "none",
                              }}
                            >
                              {link.displayLabel}
                            </a>
                          ),
                        })),
                      }}
                    >
                      <button
                        type="button"
                        className="realm-cell-trigger"
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          gap: 5,
                          color: "var(--text-2)",
                          fontSize: "var(--fs-pill)",
                          fontWeight: 500,
                        }}
                      >
                        <IconPopOut size={13} />
                        <span>{`Open… (${resolved.length})`}</span>
                        <IconChevronDown size={11} />
                      </button>
                    </Dropdown>
                  );
                }
                return (
                  <button
                    type="button"
                    aria-label={`Add source for ${task.code}`}
                    className="realm-cell-trigger"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!onSaveTaskExternalLinks) {
                        onOpenDetail(task);
                        return;
                      }
                      void (async () => {
                        let text = "";
                        if (
                          typeof navigator !== "undefined" &&
                          navigator.clipboard?.readText
                        ) {
                          try {
                            text = (
                              await navigator.clipboard.readText()
                            ).trim();
                          } catch {
                            text = "";
                          }
                        }
                        if (text && /^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
                          await onSaveTaskExternalLinks(task, [
                            ...(task.externalLinks ?? []),
                            { id: `ext-${Date.now()}`, url: text },
                          ]);
                          return;
                        }
                        onOpenDetail(task);
                      })();
                    }}
                  >
                    <IconCopyLink size={14} color="var(--text-5)" />
                  </button>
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
      hoveredRowId,
      openScheduleTaskId,
      addingUnderId,
      editingRowId,
      editingName,
      getAllowedNextStatuses,
      getStatusStage,
      getTaskAvailability,
      getTaskDependencies,
      dimUnavailable,
      onOpenDetail,
      onFocusTask,
      onCopyLink,
      onRenameTask,
      onTransitionStatus,
      onChangePriority,
      onUpdateSchedule,
      resolveTaskExternalLinks,
      onSaveTaskExternalLinks,
      selectedTaskIds,
      onToggleSelectTask,
    ],
  );

  const table = useReactTable({
    data,
    columns,
    state: { expanded },
    onExpandedChange: setExpanded,
    getSubRows: (row) => row.subRows,
    getCoreRowModel: getCoreRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
  });

  const submitQuickSubtask = async (
    parentTask: TTask,
    draft: InlineTaskDraft,
  ) => {
    await onCreateSubtask(parentTask, draft.title, draft);
  };

  const colWidths = getOutlinerColumnWidths(compact);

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
        <col style={{ width: colWidths.status }} />
        <col style={{ width: colWidths.priority }} />
        <col style={{ width: colWidths.dates }} />
        {!compact && <col style={{ width: colWidths.source }} />}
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
              isHovered={hoveredRowId === task.id}
              dropZone={dropZone}
              addingUnderId={addingUnderId}
              isEditing={editingRowId === task.id}
              composerVisibleFields={composerVisibleFields}
              composerFieldOptions={composerFieldOptions}
              onChangeComposerFields={onChangeComposerFields}
              taskTypeOptions={taskTypeOptions}
              gutterWidth={
                dndEnabled || onToggleSelectTask ? OUTLINER_GUTTER_WIDTH : 0
              }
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
              onMouseEnter={() => setHoveredRowId(task.id)}
              onOpenDetail={onOpenDetail}
              onMouseLeave={() =>
                setHoveredRowId((prev) => (prev === task.id ? null : prev))
              }
              onSubmitQuickSubtask={submitQuickSubtask}
              onCancelQuickSubtask={() => setAddingUnderId(null)}
            />
          );
        })}
      </tbody>
    </table>
  );
}
