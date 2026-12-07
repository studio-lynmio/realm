import {
  DndContext,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  CaretRight,
  Check,
  DotsSixVertical,
  Flag,
  GitBranch,
  Link,
  PencilSimple,
  Plus,
} from "@phosphor-icons/react";
import {
  type ColumnDef,
  type ExpandedState,
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  type Row,
  useReactTable,
} from "@tanstack/react-table";
import {
  Dropdown,
  Input,
  type MenuProps,
  Modal,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { PriorityTag, StatusIcon, StatusTag } from "./StatusTag";
import { StatusGlyph } from "./status-glyph";
import {
  formatPriorityLabel,
  PRIORITY_FLAG_COLORS,
  REALM_PALETTE,
  STATUS_COLOR_MAP,
  STATUS_LABELS,
} from "./theme";

export interface OutlinerTaskItem {
  id: string;
  code: string;
  name: string;
  status: string;
  priority: string;
  sortOrder?: number;
  archivedAt?: string | null;
}

export interface OutlinerTreeNode<
  TTask extends OutlinerTaskItem = OutlinerTaskItem,
> {
  task: TTask;
  depth: number;
  totalDescendants: number;
  doneDescendants: number;
  subRows?: OutlinerTreeNode<TTask>[];
}

export interface OutlinerGroup<
  TTask extends OutlinerTaskItem = OutlinerTaskItem,
> {
  key: string;
  label: string;
  nodes: OutlinerTreeNode<TTask>[];
}

export interface TaskOutlinerTableProps<
  TTask extends OutlinerTaskItem = OutlinerTaskItem,
> {
  groups: readonly OutlinerGroup<TTask>[];
  showGroupHeaders?: boolean;
  groupByMode?: "status" | "stage" | "priority" | "none";
  compact?: boolean;
  rootTaskId?: string | null;
  getAllowedNextStatuses?: (task: TTask) => readonly string[];
  getStatusStage?: (status: string) => { key: string; label: string };
  isDescendant?: (ancestorId: string, candidateId: string) => boolean;
  onOpenDetail: (task: TTask) => void;
  onFocusTask: (task: TTask) => void;
  onCopyLink?: (task: TTask) => void;
  onCopyMarkdownLink?: (task: TTask) => void;
  onCopyCode?: (task: TTask) => void;
  onOpenInNewTab?: (task: TTask) => void;
  onOpenInDrawer?: (task: TTask) => void;
  onToggleArchive?: (task: TTask) => Promise<void> | void;
  onDeleteTask?: (task: TTask) => Promise<void> | void;
  selectedTaskIds?: ReadonlySet<string>;
  onToggleSelectTask?: (task: TTask) => void;
  onRenameTask: (task: TTask, nextName: string) => Promise<void> | void;
  onCreateSubtask: (parentTask: TTask, title: string) => Promise<void> | void;
  onCreateTaskInGroup?: (
    groupKey: string,
    title: string,
  ) => Promise<void> | void;
  onTransitionStatus: (task: TTask, toStatus: string) => Promise<void> | void;
  onChangePriority: (task: TTask, priority: string) => Promise<void> | void;
  onMoveTask?: (
    taskId: string,
    newParentTaskId: string | null,
    sortOrder: number,
  ) => Promise<void> | void;
}

type DropZone = "before" | "inside" | "after";

interface DropIndicator {
  targetTaskId: string;
  zone: DropZone;
}

interface TaskPlacement<TTask extends OutlinerTaskItem> {
  task: TTask;
  parentId: string | null;
  prevOrder: number | null;
  nextOrder: number | null;
  lastChildOrder: number | null;
}

const PRIORITY_OPTIONS = ["urgent", "high", "medium", "low"] as const;

function computeDropSortOrder(
  prevOrder: number | null,
  nextOrder: number | null,
): number {
  if (prevOrder !== null && nextOrder !== null) {
    return (prevOrder + nextOrder) / 2;
  }
  if (prevOrder !== null) {
    return prevOrder + 1000;
  }
  if (nextOrder !== null) {
    return nextOrder - 1000;
  }
  return 1000;
}

function buildPlacementMap<TTask extends OutlinerTaskItem>(
  nodes: readonly OutlinerTreeNode<TTask>[],
  parentId: string | null,
  out: Map<string, TaskPlacement<TTask>>,
): void {
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (!node) {
      continue;
    }
    const prevNode = i > 0 ? nodes[i - 1] : undefined;
    const nextNode = i + 1 < nodes.length ? nodes[i + 1] : undefined;
    const children = node.subRows ?? [];
    const lastChild =
      children.length > 0 ? children[children.length - 1] : undefined;

    out.set(node.task.id, {
      task: node.task,
      parentId,
      prevOrder: prevNode ? (prevNode.task.sortOrder ?? 1000) : null,
      nextOrder: nextNode ? (nextNode.task.sortOrder ?? 1000) : null,
      lastChildOrder: lastChild ? (lastChild.task.sortOrder ?? 1000) : null,
    });

    if (children.length > 0) {
      buildPlacementMap(children, node.task.id, out);
    }
  }
}

function DragHandleButton({
  taskId,
  taskCode,
  visible,
}: {
  taskId: string;
  taskCode: string;
  visible: boolean;
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: `task:${taskId}`,
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      aria-label={`Drag ${taskCode}`}
      className={
        visible
          ? "realm-drag-handle realm-drag-handle--visible"
          : "realm-drag-handle"
      }
      {...attributes}
      {...listeners}
      onClick={(e) => e.stopPropagation()}
    >
      <DotsSixVertical size={13} weight="bold" />
    </button>
  );
}

function OutlinerRow<TTask extends OutlinerTaskItem>({
  row,
  compact,
  isHovered,
  dropZone,
  addingUnderId,
  newSubtaskTitle,
  submittingSubtask,
  contextMenu,
  onMouseEnter,
  onMouseLeave,
  onChangeNewSubtaskTitle,
  onSubmitQuickSubtask,
  onCancelQuickSubtask,
}: {
  row: Row<OutlinerTreeNode<TTask>>;
  compact: boolean;
  isHovered: boolean;
  dropZone: DropZone | null;
  addingUnderId: string | null;
  newSubtaskTitle: string;
  submittingSubtask: boolean;
  contextMenu: MenuProps;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onChangeNewSubtaskTitle: (val: string) => void;
  onSubmitQuickSubtask: (task: TTask) => Promise<void>;
  onCancelQuickSubtask: () => void;
}) {
  const task = row.original.task;
  const { setNodeRef } = useDroppable({
    id: `task:${task.id}`,
  });

  const dropBoxShadow =
    dropZone === "before"
      ? `inset 0 2px 0 0 ${REALM_PALETTE.accent}`
      : dropZone === "after"
        ? `inset 0 -2px 0 0 ${REALM_PALETTE.accent}`
        : dropZone === "inside"
          ? `inset 3px 0 0 0 ${REALM_PALETTE.accent}, inset 0 0 0 1px ${REALM_PALETTE.accent}`
          : undefined;

  const cellPadding = compact ? "2px 6px" : "4px 10px";
  const indentPx = compact ? 16 : 20;

  return (
    <Fragment>
      <Dropdown trigger={["contextMenu"]} menu={contextMenu}>
        <tr
          ref={setNodeRef}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
          style={{
            borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
            backgroundColor:
              dropZone === "inside"
                ? REALM_PALETTE.accentSubtle
                : isHovered
                  ? REALM_PALETTE.bgHover
                  : "transparent",
            boxShadow: dropBoxShadow,
            transition: "background-color 0.12s ease",
          }}
        >
          {row.getVisibleCells().map((cell) => (
            <td key={cell.id} style={{ padding: cellPadding }}>
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </td>
          ))}
        </tr>
      </Dropdown>
      {addingUnderId === task.id && (
        <tr
          style={{
            borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
            backgroundColor: REALM_PALETTE.bgBase,
          }}
        >
          <td
            colSpan={3}
            style={{
              padding: compact ? "4px 6px" : "6px 10px",
              paddingLeft: (row.depth + 1) * indentPx + 36,
            }}
          >
            <Input
              size="small"
              autoFocus
              disabled={submittingSubtask}
              placeholder={`Add subtask under ${task.code} (Enter to create, Esc to cancel)`}
              value={newSubtaskTitle}
              onChange={(e) => onChangeNewSubtaskTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void onSubmitQuickSubtask(task);
                } else if (e.key === "Escape") {
                  onCancelQuickSubtask();
                }
              }}
              style={{ maxWidth: 420 }}
            />
          </td>
        </tr>
      )}
    </Fragment>
  );
}

function OutlinerGroupHeader<TTask extends OutlinerTaskItem>({
  group,
  groupByMode,
  isCollapsed,
  droppableEnabled,
  isOver,
  onToggleCollapse,
  onStartAddTask,
}: {
  group: OutlinerGroup<TTask>;
  groupByMode: "status" | "stage" | "priority" | "none";
  isCollapsed: boolean;
  droppableEnabled: boolean;
  isOver: boolean;
  onToggleCollapse: () => void;
  onStartAddTask?: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const { setNodeRef } = useDroppable({
    id: `group:${group.key}`,
    disabled: !droppableEnabled,
  });

  const pillColor = STATUS_COLOR_MAP[group.key] ?? "default";
  const groupLabel = STATUS_LABELS[group.key] ?? group.label;

  return (
    <section
      ref={setNodeRef}
      aria-label={groupLabel}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-start",
        gap: 8,
        padding: "6px 4px",
        borderRadius: 6,
        backgroundColor: isOver ? REALM_PALETTE.accentSubtle : "transparent",
        boxShadow: isOver
          ? `inset 0 0 0 2px ${REALM_PALETTE.accent}`
          : undefined,
      }}
    >
      <button
        type="button"
        onClick={onToggleCollapse}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          border: "none",
          background: "transparent",
          padding: 0,
          color: REALM_PALETTE.textPrimary,
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <CaretRight
          size={12}
          weight="fill"
          style={{
            color: REALM_PALETTE.textTertiary,
            transform: isCollapsed ? "rotate(0deg)" : "rotate(90deg)",
            transition: "transform 0.15s ease",
          }}
        />
        {groupByMode === "status" ? (
          <StatusTag status={group.key} />
        ) : groupByMode === "priority" ? (
          <PriorityTag priority={group.key} />
        ) : (
          <Tag color={pillColor} style={{ margin: 0 }}>
            {groupLabel}
          </Tag>
        )}
        <Typography.Text
          style={{ fontSize: 12, color: REALM_PALETTE.textTertiary }}
        >
          {group.nodes.length}
        </Typography.Text>
      </button>
      {onStartAddTask && (
        <Tooltip title="Add Task">
          <button
            type="button"
            aria-label={`Add task to ${group.key}`}
            onClick={(e) => {
              e.stopPropagation();
              onStartAddTask();
            }}
            style={{
              width: 22,
              height: 22,
              borderRadius: 4,
              border: "none",
              background: "transparent",
              color: REALM_PALETTE.textSecondary,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              opacity: hovered ? 1 : 0,
              transition: "opacity 0.12s ease",
              padding: 0,
            }}
          >
            <Plus size={13} weight="fill" />
          </button>
        </Tooltip>
      )}
    </section>
  );
}

function buildStatusMenuItems(
  currentStatus: string,
  nextStatuses: readonly string[],
  getStatusStage?: (status: string) => { key: string; label: string },
): NonNullable<MenuProps["items"]> {
  const allStatuses = Array.from(new Set([currentStatus, ...nextStatuses]));
  const renderStatusLabel = (status: string) => (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        width: "100%",
      }}
    >
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <StatusIcon status={status} size={16} />
        <span>{STATUS_LABELS[status] ?? status}</span>
      </span>
      {status === currentStatus && (
        <Check size={12} weight="bold" color={REALM_PALETTE.textTertiary} />
      )}
    </span>
  );

  if (!getStatusStage) {
    return allStatuses.map((status) => ({
      key: status,
      disabled: status === currentStatus,
      label: renderStatusLabel(status),
    }));
  }
  const grouped = new Map<
    string,
    {
      label: string;
      children: Array<{
        key: string;
        disabled: boolean;
        label: React.ReactNode;
      }>;
    }
  >();
  for (const status of allStatuses) {
    const stage = getStatusStage(status);
    const existing = grouped.get(stage.key) ?? {
      label: stage.label,
      children: [],
    };
    existing.children.push({
      key: status,
      disabled: status === currentStatus,
      label: renderStatusLabel(status),
    });
    grouped.set(stage.key, existing);
  }
  return Array.from(grouped.entries()).map(([stageKey, val]) => ({
    type: "group" as const,
    key: stageKey,
    label: val.label,
    children: val.children,
  }));
}

function OutlinerGroupTable<TTask extends OutlinerTaskItem>({
  nodes,
  compact,
  dndEnabled,
  dropIndicator,
  getAllowedNextStatuses,
  getStatusStage,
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
  onMoveTask,
}: {
  nodes: readonly OutlinerTreeNode<TTask>[];
  compact: boolean;
  dndEnabled: boolean;
  dropIndicator: DropIndicator | null;
  getAllowedNextStatuses?: ((task: TTask) => readonly string[]) | undefined;
  getStatusStage?:
    | ((status: string) => { key: string; label: string })
    | undefined;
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
  onCreateSubtask: (parentTask: TTask, title: string) => Promise<void> | void;
  onTransitionStatus: (task: TTask, toStatus: string) => Promise<void> | void;
  onChangePriority: (task: TTask, priority: string) => Promise<void> | void;
  onMoveTask?:
    | ((
        taskId: string,
        newParentTaskId: string | null,
        sortOrder: number,
      ) => Promise<void> | void)
    | undefined;
}) {
  const [expanded, setExpanded] = useState<ExpandedState>(true);
  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [addingUnderId, setAddingUnderId] = useState<string | null>(null);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [submittingSubtask, setSubmittingSubtask] = useState(false);

  const data = useMemo(() => [...nodes], [nodes]);
  const indentPx = compact ? 16 : 20;

  const buildTaskMenu = useMemo(
    () =>
      (row: Row<OutlinerTreeNode<TTask>>): MenuProps => {
        const task = row.original.task;
        const nextStatuses = getAllowedNextStatuses
          ? getAllowedNextStatuses(task)
          : [];

        const topItems: NonNullable<MenuProps["items"]> = [];
        if (onCopyLink) {
          topItems.push({
            key: "copy-link",
            label: "Copy link",
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              onCopyLink(task);
            },
          });
        }
        if (onCopyMarkdownLink) {
          topItems.push({
            key: "copy-md-link",
            label: "Copy Markdown link",
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              onCopyMarkdownLink(task);
            },
          });
        }
        if (onCopyCode) {
          topItems.push({
            key: "copy-code",
            label: "Copy ID",
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              onCopyCode(task);
            },
          });
        }
        if (onOpenInNewTab) {
          topItems.push({
            key: "open-new-tab",
            label: "Open in new tab",
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              onOpenInNewTab(task);
            },
          });
        }

        const editViewItems: NonNullable<MenuProps["items"]> = [
          {
            key: "rename",
            label: "Rename",
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              setEditingRowId(task.id);
              setEditingName(task.name);
            },
          },
          {
            key: "add-subtask",
            label: "Add subtask",
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              setAddingUnderId(task.id);
              setNewSubtaskTitle("");
              if (!row.getIsExpanded() && row.getCanExpand()) {
                row.toggleExpanded(true);
              }
            },
          },
          {
            key: "zoom-in",
            label: "Zoom into task",
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              onFocusTask(task);
            },
          },
        ];
        if (onOpenInDrawer) {
          editViewItems.push({
            key: "open-drawer",
            label: "Open to the side (Drawer)",
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              onOpenInDrawer(task);
            },
          });
        }

        const hierarchyItems: NonNullable<MenuProps["items"]> = [];
        if (nextStatuses.length > 0) {
          hierarchyItems.push({
            key: "status",
            label: "Status",
            children: Array.from(new Set([task.status, ...nextStatuses])).map(
              (status) => ({
                key: `status:${status}`,
                disabled: status === task.status,
                label: (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 16,
                      width: "100%",
                    }}
                  >
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <StatusIcon status={status} size={16} />
                      <span>{STATUS_LABELS[status] ?? status}</span>
                    </span>
                    {status === task.status && (
                      <Check
                        size={12}
                        weight="bold"
                        color={REALM_PALETTE.textTertiary}
                      />
                    )}
                  </span>
                ),
                onClick: ({ domEvent }) => {
                  domEvent.stopPropagation();
                  if (status !== task.status) {
                    void onTransitionStatus(task, status);
                  }
                },
              }),
            ),
          });
        }
        hierarchyItems.push({
          key: "priority",
          label: "Priority",
          children: PRIORITY_OPTIONS.map((p) => ({
            key: `priority:${p}`,
            disabled: p === task.priority,
            label: (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                  width: "100%",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Flag
                    size={13}
                    weight="fill"
                    color={PRIORITY_FLAG_COLORS[p] ?? "#71717a"}
                  />
                  <span>{formatPriorityLabel(p)}</span>
                </span>
                {p === task.priority && (
                  <Check
                    size={12}
                    weight="bold"
                    color={REALM_PALETTE.textTertiary}
                  />
                )}
              </span>
            ),
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              if (p !== task.priority) {
                void onChangePriority(task, p);
              }
            },
          })),
        });
        if (row.depth > 0 && onMoveTask) {
          hierarchyItems.push({
            key: "move-top",
            label: "Move to top level",
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              void onMoveTask(task.id, null, task.sortOrder ?? 1000);
            },
          });
        }

        const items: NonNullable<MenuProps["items"]> = [
          ...(topItems.length > 0
            ? [...topItems, { type: "divider" as const }]
            : []),
          ...editViewItems,
          { type: "divider" as const },
          ...hierarchyItems,
        ];
        if (onToggleArchive || onDeleteTask) {
          items.push({ type: "divider" as const });
        }
        if (onToggleArchive) {
          items.push({
            key: "toggle-archive",
            label: task.archivedAt ? "Unarchive" : "Archive",
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              void onToggleArchive(task);
            },
          });
        }
        if (onDeleteTask) {
          items.push({
            key: "delete",
            label: "Delete",
            danger: true,
            onClick: ({ domEvent }) => {
              domEvent.stopPropagation();
              Modal.confirm({
                title: "Delete this item?",
                content: `"${task.name}" and any nested subtasks will be removed.`,
                okText: "Delete",
                okButtonProps: { danger: true },
                cancelText: "Cancel",
                onOk: () => onDeleteTask(task),
              });
            },
          });
        }

        return { items };
      },
    [
      getAllowedNextStatuses,
      onChangePriority,
      onCopyCode,
      onCopyLink,
      onCopyMarkdownLink,
      onDeleteTask,
      onFocusTask,
      onMoveTask,
      onOpenInDrawer,
      onOpenInNewTab,
      onToggleArchive,
      onTransitionStatus,
    ],
  );

  const columns = useMemo<ColumnDef<OutlinerTreeNode<TTask>>[]>(
    () => [
      {
        id: "name",
        header: "Task",
        cell: ({ row }) => {
          const node = row.original;
          const task = node.task;
          const isHovered = hoveredRowId === task.id;
          const isEditing = editingRowId === task.id;
          const isSelected = selectedTaskIds?.has(task.id) ?? false;
          const hasAnySelection = (selectedTaskIds?.size ?? 0) > 0;
          const gutterWidth = dndEnabled || onToggleSelectTask ? 44 : 0;
          const nextStatuses = getAllowedNextStatuses
            ? getAllowedNextStatuses(task)
            : [];

          return (
            <div
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                minHeight: compact ? 28 : 32,
              }}
            >
              {gutterWidth > 0 && (
                <div
                  style={{
                    width: gutterWidth,
                    flexShrink: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  {dndEnabled ? (
                    <DragHandleButton
                      taskId={task.id}
                      taskCode={task.code}
                      visible={isHovered && !isEditing}
                    />
                  ) : (
                    <span style={{ width: 16, flexShrink: 0 }} />
                  )}
                  {onToggleSelectTask && (
                    <input
                      type="checkbox"
                      checked={isSelected}
                      aria-label={`Select ${task.code}`}
                      className={
                        isHovered || isSelected || hasAnySelection
                          ? "realm-row-checkbox realm-row-checkbox--visible"
                          : "realm-row-checkbox"
                      }
                      onChange={() => onToggleSelectTask(task)}
                      onClick={(e) => e.stopPropagation()}
                    />
                  )}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  flex: 1,
                  minWidth: 0,
                  paddingLeft: row.depth * indentPx,
                  gap: compact ? 6 : 8,
                }}
              >
                {row.depth > 0 &&
                  Array.from({ length: row.depth }, (_, i) => i).map(
                    (depthLevel) => (
                      <span
                        key={`${task.id}-guide-${depthLevel}`}
                        aria-hidden="true"
                        style={{
                          position: "absolute",
                          left: gutterWidth + depthLevel * indentPx + 8,
                          top: -4,
                          bottom: -4,
                          width: 1,
                          backgroundColor: "rgba(255, 255, 255, 0.08)",
                          pointerEvents: "none",
                        }}
                      />
                    ),
                  )}

                <button
                  type="button"
                  aria-label={
                    row.getIsExpanded() ? "Collapse row" : "Expand row"
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    row.toggleExpanded();
                  }}
                  style={{
                    width: 18,
                    height: 18,
                    border: "none",
                    background: "transparent",
                    color: "var(--text-4)",
                    cursor: row.getCanExpand() ? "pointer" : "default",
                    visibility: row.getCanExpand() ? "visible" : "hidden",
                    padding: 0,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11,
                    flexShrink: 0,
                  }}
                >
                  <CaretRight
                    size={12}
                    weight="fill"
                    style={{
                      transform: row.getIsExpanded()
                        ? "rotate(90deg)"
                        : "rotate(0deg)",
                      transition: "transform 0.15s ease",
                    }}
                  />
                </button>

                {nextStatuses.length > 0 ? (
                  <Dropdown
                    trigger={["click"]}
                    menu={{
                      items: buildStatusMenuItems(
                        task.status,
                        nextStatuses,
                        getStatusStage,
                      ),
                      onClick: ({ key, domEvent }) => {
                        domEvent.stopPropagation();
                        if (key !== task.status) {
                          void onTransitionStatus(task, key);
                        }
                      },
                    }}
                  >
                    <button
                      type="button"
                      aria-label={`Change status of ${task.code}`}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        border: "none",
                        background: "transparent",
                        padding: 0,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        flexShrink: 0,
                      }}
                    >
                      <StatusGlyph status={task.status} size={16} />
                    </button>
                  </Dropdown>
                ) : (
                  <StatusGlyph status={task.status} size={16} />
                )}

                {isEditing ? (
                  <Input
                    size="small"
                    autoFocus
                    aria-label="Inline rename task"
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const trimmed = editingName.trim();
                        setEditingRowId(null);
                        if (trimmed && trimmed !== task.name) {
                          void onRenameTask(task, trimmed);
                        }
                      } else if (e.key === "Escape") {
                        setEditingRowId(null);
                      }
                    }}
                    onBlur={() => {
                      const trimmed = editingName.trim();
                      setEditingRowId(null);
                      if (trimmed && trimmed !== task.name) {
                        void onRenameTask(task, trimmed);
                      }
                    }}
                    style={{ maxWidth: 320 }}
                  />
                ) : (
                  <button
                    type="button"
                    title={`${task.code} · ${task.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDetail(task);
                    }}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "var(--text-2)",
                      cursor: "pointer",
                      padding: 0,
                      textAlign: "left",
                      fontSize: 14,
                      fontWeight: 500,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {task.name}
                  </button>
                )}

                {node.totalDescendants > 0 && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 3,
                      fontSize: 11,
                      color: "var(--text-4)",
                      flexShrink: 0,
                    }}
                  >
                    <GitBranch size={12} weight="fill" />
                    <span>{node.totalDescendants}</span>
                  </span>
                )}

                {!isEditing && (
                  <button
                    type="button"
                    aria-label={`Open ${task.code} detail`}
                    onClick={() => onOpenDetail(task)}
                    style={{
                      flex: 1,
                      minWidth: 16,
                      minHeight: compact ? 28 : 32,
                      border: "none",
                      background: "transparent",
                      cursor: "pointer",
                      padding: 0,
                    }}
                  />
                )}
              </div>

              {isHovered && !isEditing && (
                <div
                  style={{
                    position: "absolute",
                    right: 4,
                    top: "50%",
                    transform: "translateY(-50%)",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    paddingLeft: 28,
                    paddingRight: 4,
                    background: `linear-gradient(to right, transparent, ${REALM_PALETTE.bgHover} 28%)`,
                  }}
                >
                  <Tooltip title="Add subtask">
                    <button
                      type="button"
                      aria-label={`Add subtask to ${task.code}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAddingUnderId(task.id);
                        setNewSubtaskTitle("");
                        if (!row.getIsExpanded() && row.getCanExpand()) {
                          row.toggleExpanded(true);
                        }
                      }}
                      style={actionBtnStyle}
                    >
                      <Plus size={14} weight="fill" />
                    </button>
                  </Tooltip>
                  <Tooltip title="Rename">
                    <button
                      type="button"
                      aria-label={`Edit name of ${task.code}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingRowId(task.id);
                        setEditingName(task.name);
                      }}
                      style={actionBtnStyle}
                    >
                      <PencilSimple size={14} weight="fill" />
                    </button>
                  </Tooltip>
                  {onCopyLink && (
                    <Tooltip title="Copy link">
                      <button
                        type="button"
                        aria-label={`Copy link ${task.code}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopyLink(task);
                        }}
                        style={actionBtnStyle}
                      >
                        <Link size={14} weight="fill" />
                      </button>
                    </Tooltip>
                  )}
                </div>
              )}
            </div>
          );
        },
      },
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
                items: PRIORITY_OPTIONS.map((p) => ({
                  key: p,
                  disabled: p === task.priority,
                  label: (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 16,
                        width: "100%",
                      }}
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <Flag
                          size={13}
                          weight="fill"
                          color={PRIORITY_FLAG_COLORS[p] ?? "#71717a"}
                        />
                        <span>{formatPriorityLabel(p)}</span>
                      </span>
                      {p === task.priority && (
                        <Check
                          size={12}
                          weight="bold"
                          color={REALM_PALETTE.textTertiary}
                        />
                      )}
                    </span>
                  ),
                })),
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
    ],
    [
      compact,
      indentPx,
      dndEnabled,
      hoveredRowId,
      editingRowId,
      editingName,
      getAllowedNextStatuses,
      getStatusStage,
      onOpenDetail,
      onCopyLink,
      onRenameTask,
      onTransitionStatus,
      onChangePriority,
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

  const submitQuickSubtask = async (parentTask: TTask) => {
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed || submittingSubtask) {
      setAddingUnderId(null);
      return;
    }
    setSubmittingSubtask(true);
    try {
      await onCreateSubtask(parentTask, trimmed);
      setAddingUnderId(null);
      setNewSubtaskTitle("");
    } finally {
      setSubmittingSubtask(false);
    }
  };

  return (
    <table
      style={{
        width: "100%",
        borderCollapse: "collapse",
        tableLayout: "fixed",
      }}
    >
      <thead>
        {table.getHeaderGroups().map((headerGroup) => (
          <tr
            key={headerGroup.id}
            style={{
              borderBottom: `1px solid ${REALM_PALETTE.border}`,
              color: REALM_PALETTE.textTertiary,
              fontSize: 12,
              fontWeight: 500,
              textAlign: "left",
            }}
          >
            {headerGroup.headers.map((header) => (
              <th
                key={header.id}
                style={{
                  padding: compact ? "6px 6px" : "8px 10px",
                  paddingLeft:
                    header.id === "name" && (dndEnabled || onToggleSelectTask)
                      ? 44 + (compact ? 6 : 10)
                      : undefined,
                  fontWeight: 500,
                  width:
                    header.id === "status"
                      ? compact
                        ? 125
                        : 160
                      : header.id === "priority"
                        ? compact
                          ? 90
                          : 110
                        : undefined,
                }}
              >
                {flexRender(
                  header.column.columnDef.header,
                  header.getContext(),
                )}
              </th>
            ))}
          </tr>
        ))}
      </thead>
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
              newSubtaskTitle={newSubtaskTitle}
              submittingSubtask={submittingSubtask}
              contextMenu={buildTaskMenu(row)}
              onMouseEnter={() => setHoveredRowId(task.id)}
              onMouseLeave={() =>
                setHoveredRowId((prev) => (prev === task.id ? null : prev))
              }
              onChangeNewSubtaskTitle={setNewSubtaskTitle}
              onSubmitQuickSubtask={submitQuickSubtask}
              onCancelQuickSubtask={() => {
                setAddingUnderId(null);
                setNewSubtaskTitle("");
              }}
            />
          );
        })}
      </tbody>
    </table>
  );
}

const actionBtnStyle: React.CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: 4,
  border: `1px solid ${REALM_PALETTE.border}`,
  backgroundColor: REALM_PALETTE.bgElevated,
  color: REALM_PALETTE.textPrimary,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 12,
  lineHeight: 1,
  padding: 0,
};

export function TaskOutlinerTable<TTask extends OutlinerTaskItem>({
  groups,
  showGroupHeaders = true,
  groupByMode = "status",
  compact = false,
  rootTaskId = null,
  getAllowedNextStatuses,
  getStatusStage,
  isDescendant,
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
  onCreateTaskInGroup,
  onTransitionStatus,
  onChangePriority,
  onMoveTask,
}: TaskOutlinerTableProps<TTask>) {
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const [addingGroupKey, setAddingGroupKey] = useState<string | null>(null);
  const [newGroupTaskTitle, setNewGroupTaskTitle] = useState("");
  const [submittingGroupTask, setSubmittingGroupTask] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(
    null,
  );
  const [overGroupKey, setOverGroupKey] = useState<string | null>(null);
  const pointerYRef = useRef<number>(0);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
  );

  useEffect(() => {
    if (!activeTaskId) {
      return;
    }
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    const handlePointerMove = (e: PointerEvent) => {
      pointerYRef.current = e.clientY;
    };
    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });

    return () => {
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener("pointermove", handlePointerMove);
    };
  }, [activeTaskId]);

  const placementMap = useMemo(() => {
    const map = new Map<string, TaskPlacement<TTask>>();
    for (const group of groups) {
      buildPlacementMap(group.nodes, rootTaskId, map);
    }
    return map;
  }, [groups, rootTaskId]);

  const activeTask = activeTaskId
    ? (placementMap.get(activeTaskId)?.task ?? null)
    : null;

  const updateDropTarget = (
    overId: string | undefined,
    overRect: { top: number; height: number } | undefined,
    draggedId: string,
  ) => {
    if (!overId) {
      setDropIndicator(null);
      setOverGroupKey(null);
      return;
    }

    if (
      overId.startsWith("group:") &&
      showGroupHeaders &&
      groupByMode === "status"
    ) {
      setDropIndicator(null);
      setOverGroupKey(overId.slice("group:".length));
      return;
    }

    setOverGroupKey(null);

    if (!overId.startsWith("task:") || !overRect) {
      setDropIndicator(null);
      return;
    }

    const targetId = overId.slice("task:".length);
    if (
      targetId === draggedId ||
      (isDescendant && isDescendant(draggedId, targetId))
    ) {
      setDropIndicator(null);
      return;
    }

    const ratio =
      overRect.height > 0
        ? (pointerYRef.current - overRect.top) / overRect.height
        : 0.5;
    const zone: DropZone =
      ratio < 0.25 ? "before" : ratio > 0.75 ? "after" : "inside";
    setDropIndicator({ targetTaskId: targetId, zone });
  };

  const handleDragStart = (event: DragStartEvent) => {
    const rawId = String(event.active.id);
    if (rawId.startsWith("task:")) {
      setActiveTaskId(rawId.slice("task:".length));
    }
    if (
      "clientY" in event.activatorEvent &&
      typeof event.activatorEvent.clientY === "number"
    ) {
      pointerYRef.current = event.activatorEvent.clientY;
    }
  };

  const handleDragMove = (event: DragMoveEvent) => {
    if (!activeTaskId) {
      return;
    }
    if (
      "clientY" in event.activatorEvent &&
      typeof event.activatorEvent.clientY === "number"
    ) {
      pointerYRef.current = event.activatorEvent.clientY + event.delta.y;
    }
    updateDropTarget(
      event.over ? String(event.over.id) : undefined,
      event.over?.rect,
      activeTaskId,
    );
  };

  const handleDragOver = (event: DragOverEvent) => {
    if (!activeTaskId) {
      return;
    }
    if (
      "clientY" in event.activatorEvent &&
      typeof event.activatorEvent.clientY === "number"
    ) {
      pointerYRef.current = event.activatorEvent.clientY + event.delta.y;
    }
    updateDropTarget(
      event.over ? String(event.over.id) : undefined,
      event.over?.rect,
      activeTaskId,
    );
  };

  const handleDragEnd = (_event: DragEndEvent) => {
    const draggedId = activeTaskId;
    const currentIndicator = dropIndicator;
    const targetGroup = overGroupKey;

    setActiveTaskId(null);
    setDropIndicator(null);
    setOverGroupKey(null);

    if (!draggedId) {
      return;
    }

    const draggedPlacement = placementMap.get(draggedId);
    if (!draggedPlacement) {
      return;
    }

    if (targetGroup && showGroupHeaders && groupByMode === "status") {
      if (draggedPlacement.task.status !== targetGroup) {
        void onTransitionStatus(draggedPlacement.task, targetGroup);
      }
      return;
    }

    if (!onMoveTask || !currentIndicator) {
      return;
    }

    const { targetTaskId, zone } = currentIndicator;
    if (
      targetTaskId === draggedId ||
      (isDescendant && isDescendant(draggedId, targetTaskId))
    ) {
      return;
    }

    const targetPlacement = placementMap.get(targetTaskId);
    if (!targetPlacement) {
      return;
    }

    const targetOrder = targetPlacement.task.sortOrder ?? 1000;
    let newParentId: string | null = null;
    let newSortOrder = 1000;

    if (zone === "inside") {
      newParentId = targetTaskId;
      newSortOrder =
        targetPlacement.lastChildOrder !== null
          ? targetPlacement.lastChildOrder + 1000
          : 1000;
    } else if (zone === "before") {
      newParentId = targetPlacement.parentId;
      newSortOrder = computeDropSortOrder(
        targetPlacement.prevOrder,
        targetOrder,
      );
    } else {
      newParentId = targetPlacement.parentId;
      newSortOrder = computeDropSortOrder(
        targetOrder,
        targetPlacement.nextOrder,
      );
    }

    void onMoveTask(draggedId, newParentId, newSortOrder);
  };

  if (groups.length === 0) {
    return (
      <div
        data-testid="task-outliner-table"
        style={{
          padding: compact ? 16 : 32,
          textAlign: "center",
          color: REALM_PALETTE.textSecondary,
        }}
      >
        No tasks
      </div>
    );
  }

  const dropHint = overGroupKey
    ? `→ ${STATUS_LABELS[overGroupKey] ?? overGroupKey}`
    : dropIndicator?.zone === "before"
      ? "↑ Above"
      : dropIndicator?.zone === "after"
        ? "↓ Below"
        : dropIndicator?.zone === "inside"
          ? "↳ Make subtask"
          : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setActiveTaskId(null);
        setDropIndicator(null);
        setOverGroupKey(null);
      }}
    >
      <div
        data-testid="task-outliner-table"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: compact ? 12 : 20,
        }}
      >
        {groups.map((group) => {
          const isCollapsed = Boolean(collapsedGroups[group.key]);
          const submitGroupTask = async () => {
            const trimmed = newGroupTaskTitle.trim();
            if (!trimmed || submittingGroupTask || !onCreateTaskInGroup) {
              setAddingGroupKey(null);
              return;
            }
            setSubmittingGroupTask(true);
            try {
              await onCreateTaskInGroup(group.key, trimmed);
              setAddingGroupKey(null);
              setNewGroupTaskTitle("");
            } finally {
              setSubmittingGroupTask(false);
            }
          };

          return (
            <div key={group.key}>
              {showGroupHeaders && (
                <OutlinerGroupHeader
                  group={group}
                  groupByMode={groupByMode}
                  isCollapsed={isCollapsed}
                  droppableEnabled={groupByMode === "status"}
                  isOver={overGroupKey === group.key}
                  onToggleCollapse={() =>
                    setCollapsedGroups((prev) => ({
                      ...prev,
                      [group.key]: !prev[group.key],
                    }))
                  }
                  {...(onCreateTaskInGroup
                    ? {
                        onStartAddTask: () => {
                          setCollapsedGroups((prev) => ({
                            ...prev,
                            [group.key]: false,
                          }));
                          setAddingGroupKey(group.key);
                          setNewGroupTaskTitle("");
                        },
                      }
                    : {})}
                />
              )}
              {!isCollapsed && (
                <>
                  <OutlinerGroupTable
                    nodes={group.nodes}
                    compact={compact}
                    dndEnabled={Boolean(onMoveTask)}
                    dropIndicator={dropIndicator}
                    getAllowedNextStatuses={getAllowedNextStatuses}
                    getStatusStage={getStatusStage}
                    onOpenDetail={onOpenDetail}
                    onFocusTask={onFocusTask}
                    onCopyLink={onCopyLink}
                    onCopyMarkdownLink={onCopyMarkdownLink}
                    onCopyCode={onCopyCode}
                    onOpenInNewTab={onOpenInNewTab}
                    onOpenInDrawer={onOpenInDrawer}
                    onToggleArchive={onToggleArchive}
                    onDeleteTask={onDeleteTask}
                    selectedTaskIds={selectedTaskIds}
                    onToggleSelectTask={onToggleSelectTask}
                    onRenameTask={onRenameTask}
                    onCreateSubtask={onCreateSubtask}
                    onTransitionStatus={onTransitionStatus}
                    onChangePriority={onChangePriority}
                    onMoveTask={onMoveTask}
                  />
                  {onCreateTaskInGroup && showGroupHeaders && (
                    <div
                      style={{
                        padding: "6px 10px",
                        borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
                      }}
                    >
                      {addingGroupKey === group.key ? (
                        <Input
                          size="small"
                          autoFocus
                          disabled={submittingGroupTask}
                          placeholder="Task name..."
                          value={newGroupTaskTitle}
                          onChange={(e) => setNewGroupTaskTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              void submitGroupTask();
                            } else if (e.key === "Escape") {
                              setAddingGroupKey(null);
                              setNewGroupTaskTitle("");
                            }
                          }}
                          style={{ maxWidth: 420 }}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAddingGroupKey(group.key);
                            setNewGroupTaskTitle("");
                          }}
                          style={{
                            border: "none",
                            background: "transparent",
                            color: REALM_PALETTE.textMuted,
                            cursor: "pointer",
                            padding: "2px 4px",
                            fontSize: 12,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <Plus size={12} weight="fill" />
                          <span>Add Task</span>
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
      <DragOverlay dropAnimation={null}>
        {activeTask ? (
          <div
            style={{
              width: "max-content",
              whiteSpace: "nowrap",
              pointerEvents: "none",
              padding: "5px 12px",
              borderRadius: 6,
              backgroundColor: REALM_PALETTE.bgElevated,
              border: `1px solid ${REALM_PALETTE.accent}`,
              color: REALM_PALETTE.textPrimary,
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.45)",
            }}
          >
            <span>
              {activeTask.code} · {activeTask.name}
            </span>
            {dropHint && (
              <Tag
                style={{
                  margin: 0,
                  fontSize: 11,
                  backgroundColor: REALM_PALETTE.accentSubtle,
                  color: REALM_PALETTE.accent,
                  borderColor: REALM_PALETTE.accent,
                }}
              >
                {dropHint}
              </Tag>
            )}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
