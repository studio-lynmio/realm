import {
  CaretRight,
  GitBranch,
  Link,
  PencilSimple,
  Plus,
} from "@phosphor-icons/react";
import type { ColumnDef } from "@tanstack/react-table";
import { Input, Tooltip } from "antd";
import dayjs from "dayjs";
import type { CSSProperties } from "react";
import { IconBlocking, IconWaitingOn } from "../icons";
import { StatusGlyph } from "../status-glyph";
import { REALM_PALETTE } from "../theme";
import { DragHandleButton } from "./OutlinerRow";
import {
  OUTLINER_CARET_WIDTH,
  OUTLINER_GUTTER_WIDTH,
  type OutlinerTaskItem,
  type OutlinerTreeNode,
} from "./outlinerTypes";

const actionBtnStyle: CSSProperties = {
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
  fontSize: "var(--fs-meta)",
  lineHeight: 1,
  padding: 0,
};

export interface BuildOutlinerNameColumnParams<TTask extends OutlinerTaskItem> {
  compact: boolean;
  indentPx: number;
  dndEnabled: boolean;
  hoveredRowId: string | null;
  addingUnderId: string | null;
  setAddingUnderId: (
    updater: string | null | ((prev: string | null) => string | null),
  ) => void;
  editingRowId: string | null;
  setEditingRowId: (id: string | null) => void;
  editingName: string;
  setEditingName: (name: string) => void;
  getTaskAvailability?:
    | ((
        task: TTask,
      ) => "available" | "deferred" | "blocked" | "paused" | "closed")
    | undefined;
  getTaskDependencies?:
    | ((task: TTask) => { waitingOn: string[]; blocking: string[] })
    | undefined;
  dimUnavailable: boolean;
  selectedTaskIds?: ReadonlySet<string> | undefined;
  onToggleSelectTask?: ((task: TTask) => void) | undefined;
  onOpenDetail: (task: TTask) => void;
  onFocusTask: (task: TTask) => void;
  onCopyLink?: ((task: TTask) => void) | undefined;
  onRenameTask: (task: TTask, nextName: string) => Promise<void> | void;
}

export function buildOutlinerNameColumn<TTask extends OutlinerTaskItem>(
  params: BuildOutlinerNameColumnParams<TTask>,
): ColumnDef<OutlinerTreeNode<TTask>> {
  const {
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
  } = params;

  return {
    id: "name",
    header: "Task",
    cell: ({ row }) => {
      const node = row.original;
      const task = node.task;
      const isHovered = hoveredRowId === task.id;
      const isEditing = editingRowId === task.id;
      const isSelected = selectedTaskIds?.has(task.id) ?? false;
      const hasAnySelection = (selectedTaskIds?.size ?? 0) > 0;
      const gutterWidth =
        dndEnabled || onToggleSelectTask ? OUTLINER_GUTTER_WIDTH : 0;

      return (
        <div
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            minHeight: compact ? 34 : 38,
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
                      left:
                        gutterWidth +
                        depthLevel * indentPx +
                        OUTLINER_CARET_WIDTH +
                        (compact ? 6 : 8) +
                        10,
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
                row.getCanExpand()
                  ? row.getIsExpanded()
                    ? "Collapse row"
                    : "Expand row"
                  : `Add subtask under ${task.code}`
              }
              onClick={(e) => {
                e.stopPropagation();
                if (row.getCanExpand()) {
                  row.toggleExpanded();
                } else {
                  setAddingUnderId((prev) =>
                    prev === task.id ? null : task.id,
                  );
                }
              }}
              style={{
                width: OUTLINER_CARET_WIDTH,
                height: OUTLINER_CARET_WIDTH,
                border: "none",
                background: "transparent",
                color: "var(--text-3)",
                cursor: "pointer",
                opacity:
                  row.getCanExpand() || isHovered || addingUnderId === task.id
                    ? 1
                    : 0,
                pointerEvents:
                  row.getCanExpand() || isHovered || addingUnderId === task.id
                    ? "auto"
                    : "none",
                padding: 0,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                transition: "opacity 0.12s ease, color 0.12s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = "var(--text-1)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = "var(--text-3)";
              }}
            >
              <CaretRight
                size={13}
                weight="fill"
                style={{
                  transform: (
                    row.getCanExpand()
                      ? row.getIsExpanded()
                      : addingUnderId === task.id
                  )
                    ? "rotate(90deg)"
                    : "rotate(0deg)",
                  transition: "transform 0.15s ease",
                }}
              />
            </button>

            <Tooltip title="Focus">
              <button
                type="button"
                aria-label={`Focus ${task.code}`}
                className="realm-bullet-focus"
                onClick={(e) => {
                  e.stopPropagation();
                  onFocusTask(task);
                }}
              >
                <StatusGlyph status={task.status} size={17} />
              </button>
            </Tooltip>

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
              (() => {
                const availability = getTaskAvailability?.(task);
                const isUnavailable =
                  availability === "deferred" ||
                  availability === "blocked" ||
                  availability === "paused";
                const isClosed = availability === "closed";
                return (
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
                      color:
                        (dimUnavailable && isUnavailable) || isClosed
                          ? "var(--text-5)"
                          : "var(--text-2)",
                      textDecoration: isClosed ? "line-through" : undefined,
                      cursor: "pointer",
                      padding: 0,
                      textAlign: "left",
                      fontSize: "var(--fs-body)",
                      fontWeight: 500,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {task.name}
                  </button>
                );
              })()
            )}

            {node.totalDescendants > 0 && (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  fontSize: "var(--fs-meta)",
                  color: "var(--text-4)",
                  flexShrink: 0,
                }}
              >
                <GitBranch size={12} weight="bold" />
                <span>{node.totalDescendants}</span>
              </span>
            )}

            {(() => {
              const deps = getTaskDependencies?.(task);
              if (!deps) {
                return null;
              }
              return (
                <>
                  {deps.waitingOn.length > 0 && (
                    <Tooltip
                      title={`Blocked by: ${deps.waitingOn.join(", ")}`}
                      placement="top"
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          color: "var(--text-4)",
                          flexShrink: 0,
                        }}
                      >
                        <IconWaitingOn size={13} />
                      </span>
                    </Tooltip>
                  )}
                  {deps.blocking.length > 0 && (
                    <Tooltip
                      title={`Blocking: ${deps.blocking.join(", ")}`}
                      placement="top"
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          color: "rgba(239, 68, 68, 0.78)",
                          flexShrink: 0,
                        }}
                      >
                        <IconBlocking size={13} />
                      </span>
                    </Tooltip>
                  )}
                </>
              );
            })()}

            {getTaskAvailability?.(task) === "deferred" && task.deferUntil && (
              <span
                style={{
                  fontSize: "var(--fs-meta)",
                  color: "var(--text-5)",
                  flexShrink: 0,
                  whiteSpace: "nowrap",
                }}
              >
                Defer · {dayjs(task.deferUntil).format("MMM D")}
              </span>
            )}

            {!isEditing && (
              <button
                type="button"
                aria-label={`Open ${task.code} detail`}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenDetail(task);
                }}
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
                    if (!row.getIsExpanded() && row.getCanExpand()) {
                      row.toggleExpanded(true);
                    }
                  }}
                  style={actionBtnStyle}
                >
                  <Plus size={14} weight="bold" />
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
                  <PencilSimple size={14} weight="bold" />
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
                    <Link size={14} weight="bold" />
                  </button>
                </Tooltip>
              )}
            </div>
          )}
        </div>
      );
    },
  };
}
