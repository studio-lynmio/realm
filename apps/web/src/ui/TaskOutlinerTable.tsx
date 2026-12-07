import {
  type ColumnDef,
  type ExpandedState,
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Dropdown, Input, Space, Tag, Tooltip, Typography } from "antd";
import { Fragment, useMemo, useState } from "react";
import { PriorityTag, StatusTag } from "./StatusTag";
import { REALM_PALETTE, STATUS_COLOR_MAP, STATUS_LABELS } from "./theme";

export interface OutlinerTaskItem {
  id: string;
  code: string;
  name: string;
  status: string;
  priority: string;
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
  getAllowedNextStatuses?: (task: TTask) => readonly string[];
  getStatusStage?: (status: string) => { key: string; label: string };
  onOpenDetail: (task: TTask) => void;
  onFocusTask: (task: TTask) => void;
  onCopyLink?: (task: TTask) => void;
  onRenameTask: (task: TTask, nextName: string) => Promise<void> | void;
  onCreateSubtask: (parentTask: TTask, title: string) => Promise<void> | void;
  onTransitionStatus: (task: TTask, toStatus: string) => Promise<void> | void;
  onChangePriority: (task: TTask, priority: string) => Promise<void> | void;
}

const PRIORITY_OPTIONS = ["urgent", "high", "medium", "low"] as const;

const STATUS_DOT_COLORS: Record<string, string> = {
  todo: "#8b949e",
  in_progress: "#388bfd",
  blocked: "#f85149",
  in_review: "#d29922",
  done: "#3fb950",
  cancelled: "#bc8cff",
};

function OutlinerGroupTable<TTask extends OutlinerTaskItem>({
  nodes,
  getAllowedNextStatuses,
  getStatusStage,
  onOpenDetail,
  onFocusTask,
  onCopyLink,
  onRenameTask,
  onCreateSubtask,
  onTransitionStatus,
  onChangePriority,
}: {
  nodes: readonly OutlinerTreeNode<TTask>[];
  getAllowedNextStatuses?: ((task: TTask) => readonly string[]) | undefined;
  getStatusStage?:
    | ((status: string) => { key: string; label: string })
    | undefined;
  onOpenDetail: (task: TTask) => void;
  onFocusTask: (task: TTask) => void;
  onCopyLink?: ((task: TTask) => void) | undefined;
  onRenameTask: (task: TTask, nextName: string) => Promise<void> | void;
  onCreateSubtask: (parentTask: TTask, title: string) => Promise<void> | void;
  onTransitionStatus: (task: TTask, toStatus: string) => Promise<void> | void;
  onChangePriority: (task: TTask, priority: string) => Promise<void> | void;
}) {
  const [expanded, setExpanded] = useState<ExpandedState>(true);
  const [hoveredRowId, setHoveredRowId] = useState<string | null>(null);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [addingUnderId, setAddingUnderId] = useState<string | null>(null);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [submittingSubtask, setSubmittingSubtask] = useState(false);

  const data = useMemo(() => [...nodes], [nodes]);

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
          const dotColor = STATUS_DOT_COLORS[task.status] ?? "#8b949e";

          return (
            <div
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                paddingLeft: row.depth * 20,
                minHeight: 32,
                gap: 8,
              }}
            >
              <button
                type="button"
                aria-label={row.getIsExpanded() ? "Collapse row" : "Expand row"}
                onClick={(e) => {
                  e.stopPropagation();
                  row.toggleExpanded();
                }}
                style={{
                  width: 18,
                  height: 18,
                  border: "none",
                  background: "transparent",
                  color: REALM_PALETTE.textSecondary,
                  cursor: row.getCanExpand() ? "pointer" : "default",
                  visibility: row.getCanExpand() ? "visible" : "hidden",
                  padding: 0,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 11,
                }}
              >
                {row.getIsExpanded() ? "▾" : "▸"}
              </button>

              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  backgroundColor: dotColor,
                  flexShrink: 0,
                }}
              />

              <Typography.Text
                code
                style={{
                  fontSize: 11,
                  color: REALM_PALETTE.textSecondary,
                  flexShrink: 0,
                }}
              >
                {task.code}
              </Typography.Text>

              {isEditing ? (
                <Input
                  size="small"
                  autoFocus
                  aria-label="行内编辑任务名"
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
                  onClick={() => onOpenDetail(task)}
                  style={{
                    border: "none",
                    background: "transparent",
                    color: REALM_PALETTE.textPrimary,
                    cursor: "pointer",
                    padding: 0,
                    textAlign: "left",
                    fontSize: 13,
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
                <Tag
                  style={{
                    fontSize: 11,
                    lineHeight: "16px",
                    padding: "0 6px",
                    margin: 0,
                    flexShrink: 0,
                  }}
                >
                  {node.doneDescendants}/{node.totalDescendants}
                </Tag>
              )}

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
                      +
                    </button>
                  </Tooltip>
                  <Tooltip title="Edit name">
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
                      ✎
                    </button>
                  </Tooltip>
                  <Tooltip title="Zoom into task">
                    <button
                      type="button"
                      aria-label={`Focus ${task.code}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onFocusTask(task);
                      }}
                      style={actionBtnStyle}
                    >
                      ⌖
                    </button>
                  </Tooltip>
                  <Tooltip title="Open detail">
                    <button
                      type="button"
                      aria-label={`Open detail ${task.code}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDetail(task);
                      }}
                      style={actionBtnStyle}
                    >
                      ↗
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
                        🔗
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
          const menuItems = (() => {
            if (!getStatusStage) {
              return nextStatuses.map((status) => ({
                key: status,
                label: STATUS_LABELS[status] ?? status,
              }));
            }
            const grouped = new Map<
              string,
              { label: string; children: Array<{ key: string; label: string }> }
            >();
            for (const status of nextStatuses) {
              const stage = getStatusStage(status);
              const existing = grouped.get(stage.key) ?? {
                label: stage.label,
                children: [],
              };
              existing.children.push({
                key: status,
                label: STATUS_LABELS[status] ?? status,
              });
              grouped.set(stage.key, existing);
            }
            return Array.from(grouped.entries()).map(([stageKey, val]) => ({
              type: "group" as const,
              key: stageKey,
              label: val.label,
              children: val.children,
            }));
          })();
          return (
            <Dropdown
              trigger={["click"]}
              menu={{
                items: menuItems,
                onClick: ({ key }) => {
                  void onTransitionStatus(task, key);
                },
              }}
            >
              <button
                type="button"
                style={{
                  border: "none",
                  background: "transparent",
                  padding: 0,
                  cursor: "pointer",
                }}
              >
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
                  label: p.toUpperCase(),
                })),
                onClick: ({ key }) => {
                  if (key !== task.priority) {
                    void onChangePriority(task, key);
                  }
                },
              }}
            >
              <button
                type="button"
                style={{
                  border: "none",
                  background: "transparent",
                  padding: 0,
                  cursor: "pointer",
                }}
              >
                <PriorityTag priority={task.priority} />
              </button>
            </Dropdown>
          );
        },
      },
    ],
    [
      hoveredRowId,
      editingRowId,
      editingName,
      getAllowedNextStatuses,
      getStatusStage,
      onOpenDetail,
      onFocusTask,
      onCopyLink,
      onRenameTask,
      onTransitionStatus,
      onChangePriority,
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
              color: REALM_PALETTE.textSecondary,
              fontSize: 12,
              textAlign: "left",
            }}
          >
            {headerGroup.headers.map((header) => (
              <th
                key={header.id}
                style={{
                  padding: "8px 10px",
                  fontWeight: 500,
                  width:
                    header.id === "status"
                      ? 160
                      : header.id === "priority"
                        ? 110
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
          const isHovered = hoveredRowId === task.id;
          return (
            <Fragment key={row.id}>
              <tr
                onMouseEnter={() => setHoveredRowId(task.id)}
                onMouseLeave={() =>
                  setHoveredRowId((prev) => (prev === task.id ? null : prev))
                }
                style={{
                  borderBottom: `1px solid ${REALM_PALETTE.border}`,
                  backgroundColor: isHovered
                    ? REALM_PALETTE.bgHover
                    : "transparent",
                  transition: "background-color 0.12s ease",
                }}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} style={{ padding: "4px 10px" }}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
              {addingUnderId === task.id && (
                <tr
                  style={{
                    borderBottom: `1px solid ${REALM_PALETTE.border}`,
                    backgroundColor: REALM_PALETTE.bgBase,
                  }}
                >
                  <td
                    colSpan={3}
                    style={{
                      padding: "6px 10px",
                      paddingLeft: (row.depth + 1) * 20 + 36,
                    }}
                  >
                    <Input
                      size="small"
                      autoFocus
                      disabled={submittingSubtask}
                      placeholder={`在 ${task.code} 下新建子任务（Enter 创建，Esc 取消）`}
                      value={newSubtaskTitle}
                      onChange={(e) => setNewSubtaskTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          void submitQuickSubtask(task);
                        } else if (e.key === "Escape") {
                          setAddingUnderId(null);
                          setNewSubtaskTitle("");
                        }
                      }}
                      style={{ maxWidth: 420 }}
                    />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

const actionBtnStyle: React.CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: 6,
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
  getAllowedNextStatuses,
  getStatusStage,
  onOpenDetail,
  onFocusTask,
  onCopyLink,
  onRenameTask,
  onCreateSubtask,
  onTransitionStatus,
  onChangePriority,
}: TaskOutlinerTableProps<TTask>) {
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});

  if (groups.length === 0) {
    return (
      <div
        data-testid="task-outliner-table"
        style={{
          padding: 32,
          textAlign: "center",
          color: REALM_PALETTE.textSecondary,
        }}
      >
        暂无任务数据
      </div>
    );
  }

  return (
    <div
      data-testid="task-outliner-table"
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      {groups.map((group) => {
        const isCollapsed = Boolean(collapsedGroups[group.key]);
        const pillColor = STATUS_COLOR_MAP[group.key] ?? "default";
        const groupLabel = STATUS_LABELS[group.key] ?? group.label;

        return (
          <div
            key={group.key}
            style={{
              border: `1px solid ${REALM_PALETTE.border}`,
              borderRadius: 8,
              overflow: "hidden",
              backgroundColor: REALM_PALETTE.bgElevated,
            }}
          >
            {showGroupHeaders && (
              <button
                type="button"
                onClick={() =>
                  setCollapsedGroups((prev) => ({
                    ...prev,
                    [group.key]: !prev[group.key],
                  }))
                }
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "8px 12px",
                  border: "none",
                  borderBottom: isCollapsed
                    ? "none"
                    : `1px solid ${REALM_PALETTE.border}`,
                  backgroundColor: REALM_PALETTE.bgBase,
                  color: REALM_PALETTE.textPrimary,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <Space size={8}>
                  <span
                    style={{ fontSize: 11, color: REALM_PALETTE.textSecondary }}
                  >
                    {isCollapsed ? "▸" : "▾"}
                  </span>
                  <Tag color={pillColor} style={{ margin: 0 }}>
                    {groupLabel}
                  </Tag>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {group.nodes.length}
                  </Typography.Text>
                </Space>
              </button>
            )}
            {!isCollapsed && (
              <OutlinerGroupTable
                nodes={group.nodes}
                getAllowedNextStatuses={getAllowedNextStatuses}
                getStatusStage={getStatusStage}
                onOpenDetail={onOpenDetail}
                onFocusTask={onFocusTask}
                onCopyLink={onCopyLink}
                onRenameTask={onRenameTask}
                onCreateSubtask={onCreateSubtask}
                onTransitionStatus={onTransitionStatus}
                onChangePriority={onChangePriority}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
