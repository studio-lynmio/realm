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
import {
  IconBlocking,
  IconDescription,
  IconWaitingOn,
  KIND_ICONS,
} from "../icons";
import { StatusGlyph } from "../status-glyph";
import { REALM_PALETTE } from "../theme";
import { DragHandleButton } from "./OutlinerRow";
import {
  OUTLINER_CARET_WIDTH,
  OUTLINER_GUTTER_WIDTH,
  type OutlinerTaskItem,
  type OutlinerTreeNode,
  type TaskActionDescriptor,
} from "./outlinerTypes";
import { TaskStatusActionPopover } from "./TaskStatusActionPopover";

interface CaretPositionLike {
  offsetNode: Node;
  offset: number;
}

type DocumentWithCaretPosition = Document & {
  caretPositionFromPoint?: (x: number, y: number) => CaretPositionLike | null;
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
};

function getClickCharOffset(
  el: HTMLElement,
  x: number,
  y: number,
): number | null {
  if (typeof document === "undefined") {
    return null;
  }
  const doc = document as DocumentWithCaretPosition;
  let offsetNode: Node | null = null;
  let offset = 0;

  if (typeof doc.caretPositionFromPoint === "function") {
    const pos = doc.caretPositionFromPoint(x, y);
    if (pos) {
      offsetNode = pos.offsetNode;
      offset = pos.offset;
    }
  } else if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(x, y);
    if (range) {
      offsetNode = range.startContainer;
      offset = range.startOffset;
    }
  }

  if (!offsetNode || !el.contains(offsetNode)) {
    return null;
  }

  try {
    const preRange = document.createRange();
    preRange.selectNodeContents(el);
    preRange.setEnd(offsetNode, offset);
    return preRange.toString().length;
  } catch {
    return null;
  }
}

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
  insetGutter?: boolean;
  dndEnabled: boolean;
  addingUnderId: string | null;
  setAddingUnderId: (
    updater: string | null | ((prev: string | null) => string | null),
  ) => void;
  editingRowId: string | null;
  setEditingRowId: (id: string | null) => void;
  editingName: string;
  setEditingName: (name: string) => void;
  showNotes: boolean;
  editingNoteRowId: string | null;
  setEditingNoteRowId: (id: string | null) => void;
  editingNoteValue: string;
  setEditingNoteValue: (val: string) => void;
  editingNoteCaretOffset: number | null;
  setEditingNoteCaretOffset: (offset: number | null) => void;
  onUpdateDescription?:
    | ((task: TTask, nextDescription: string) => Promise<void> | void)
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
  getTaskContextLabel?: ((task: TTask) => string | null) | undefined;
  getTaskContextLabels?: ((task: TTask) => readonly string[]) | undefined;
  dimUnavailable: boolean;
  dimFinalized?: boolean | undefined;
  ownerDisplayMode?: "avatar_only" | "avatar_name" | undefined;
  isOwnerHidden?: boolean | undefined;
  isStatusHidden?: boolean | undefined;
  isRowSelected?: ((id: string) => boolean) | undefined;
  onSelectRow?: ((task: TTask, shiftKey?: boolean) => void) | undefined;
  getTaskActions?:
    | ((task: TTask) => readonly TaskActionDescriptor[])
    | undefined;
  onTaskAction?: ((task: TTask, actionKey: string) => void) | undefined;
  showActionTooltips?: boolean | undefined;
  showContextBadge?: boolean | undefined;
  showDependencyBadges?: boolean | undefined;
  showSubtaskBadge?: boolean | undefined;
  monochromeBullets?: boolean | undefined;
  onToggleCollapseTask?:
    | ((taskId: string, recursive?: boolean) => void)
    | undefined;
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
    insetGutter = false,
    dndEnabled,
    addingUnderId,
    setAddingUnderId,
    editingRowId,
    setEditingRowId,
    editingName,
    setEditingName,
    showNotes,
    editingNoteRowId,
    setEditingNoteRowId,
    editingNoteValue,
    setEditingNoteValue,
    editingNoteCaretOffset,
    setEditingNoteCaretOffset,
    onUpdateDescription,
    getTaskAvailability,
    getTaskDependencies,
    groupByMode = "status",
    getTaskContextLabel,
    getTaskContextLabels,
    dimUnavailable,
    dimFinalized = true,
    ownerDisplayMode: _ownerDisplayMode,
    isOwnerHidden = false,
    isStatusHidden = false,
    isRowSelected,
    onSelectRow,
    getTaskActions,
    onTaskAction,
    showActionTooltips = true,
    showContextBadge = true,
    showDependencyBadges = true,
    showSubtaskBadge = true,
    monochromeBullets = false,
    onToggleCollapseTask,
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
      const isEditing = editingRowId === task.id;
      const isEditingNote = editingNoteRowId === task.id;
      const trimmedNote = task.description?.trim() ?? "";
      const hasNote = trimmedNote.length > 0;
      const isSelected = isRowSelected
        ? isRowSelected(task.id)
        : (selectedTaskIds?.has(task.id) ?? false);
      const hasAnySelection =
        (selectedTaskIds?.size ?? 0) > 0 ||
        (isRowSelected ? isSelected : false);
      const gutterWidth =
        dndEnabled || onToggleSelectTask || onSelectRow
          ? OUTLINER_GUTTER_WIDTH
          : 0;
      const inlineGutterWidth =
        insetGutter && gutterWidth > 0 ? OUTLINER_GUTTER_WIDTH : 0;

      const commitNote = () => {
        const nextDesc = editingNoteValue.trim();
        setEditingNoteRowId(null);
        setEditingNoteCaretOffset(null);
        if (nextDesc !== (task.description ?? "").trim()) {
          void onUpdateDescription?.(task, nextDesc);
        }
      };

      return (
        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              minHeight: compact ? 32 : 36,
            }}
          >
            {gutterWidth > 0 && (
              <div
                style={
                  insetGutter
                    ? {
                        width: OUTLINER_GUTTER_WIDTH,
                        height: compact ? 32 : 36,
                        flexShrink: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "flex-end",
                        paddingRight: 4,
                        gap: 4,
                      }
                    : {
                        position: "absolute",
                        left: -OUTLINER_GUTTER_WIDTH,
                        top: 0,
                        height: compact ? 32 : 36,
                        width: OUTLINER_GUTTER_WIDTH,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "flex-end",
                        paddingRight: 4,
                        gap: 4,
                      }
                }
              >
                {dndEnabled ? (
                  <DragHandleButton taskId={task.id} taskCode={task.code} />
                ) : (
                  <span style={{ width: 16, flexShrink: 0 }} />
                )}
                {(onToggleSelectTask || onSelectRow) && (
                  <input
                    type="checkbox"
                    checked={isSelected}
                    aria-label={`Select ${task.code}`}
                    className={
                      isSelected || hasAnySelection
                        ? "realm-row-checkbox realm-row-checkbox--visible"
                        : "realm-row-checkbox"
                    }
                    onChange={() => {
                      if (!onSelectRow && onToggleSelectTask) {
                        onToggleSelectTask(task);
                      }
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onSelectRow) {
                        onSelectRow(
                          task,
                          (e.nativeEvent as MouseEvent).shiftKey,
                        );
                      } else if (onToggleSelectTask) {
                        onToggleSelectTask(task);
                      }
                    }}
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
                          inlineGutterWidth +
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
                className={
                  row.getCanExpand() || addingUnderId === task.id
                    ? "realm-leaf-caret realm-leaf-caret--visible"
                    : "realm-leaf-caret"
                }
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
                    if (onToggleCollapseTask) {
                      onToggleCollapseTask(task.id, e.altKey);
                    } else {
                      row.toggleExpanded();
                    }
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
                  cursor: "pointer",
                  padding: 0,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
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

              {isOwnerHidden &&
              isStatusHidden &&
              getTaskActions &&
              onTaskAction ? (
                <div
                  style={{
                    position: "relative",
                    display: "inline-flex",
                    alignItems: "center",
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Actions for ${task.code}`}
                    className="realm-bullet-focus"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <StatusGlyph
                      status={task.status}
                      size={17}
                      monochrome={monochromeBullets}
                    />
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Task status action menu"
                    style={{
                      position: "absolute",
                      inset: 0,
                      opacity: 0,
                      overflow: "hidden",
                      cursor: "pointer",
                      border: "none",
                      padding: 0,
                      background: "transparent",
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <TaskStatusActionPopover
                      status={task.status}
                      actions={getTaskActions(task)}
                      onActionSelect={(actionKey) =>
                        onTaskAction(task, actionKey)
                      }
                      allowedScopes={["status", "owner"]}
                      faultName={task.faultName}
                      faultData={task.faultData}
                      showActionTooltips={showActionTooltips}
                    />
                  </button>
                </div>
              ) : (
                <Tooltip title="Zoom in">
                  <button
                    type="button"
                    aria-label={`Zoom in to ${task.code}`}
                    className="realm-bullet-focus"
                    onClick={(e) => {
                      e.stopPropagation();
                      onFocusTask(task);
                    }}
                  >
                    <StatusGlyph
                      status={task.status}
                      size={17}
                      monochrome={monochromeBullets}
                    />
                  </button>
                </Tooltip>
              )}

              {isEditing ? (
                <Input
                  size="small"
                  autoFocus
                  aria-label="Inline rename task"
                  value={editingName}
                  onFocus={(e) => e.currentTarget.select()}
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
                  const isFinalStatus =
                    task.status === "completed" ||
                    task.status === "failed" ||
                    task.status === "error" ||
                    task.status === "obsolete" ||
                    task.status === "exited";
                  const shouldDim =
                    (dimUnavailable && isUnavailable) ||
                    (dimFinalized && isFinalStatus);
                  const shouldStrike =
                    isClosed || (dimFinalized && isFinalStatus);
                  return (
                    <button
                      type="button"
                      title={`${task.code} · ${task.name}`}
                      className={
                        shouldDim
                          ? "realm-task-title realm-task-title--dim"
                          : "realm-task-title"
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDetail(task);
                      }}
                      style={{
                        border: "none",
                        background: "transparent",
                        textDecoration: shouldStrike
                          ? "line-through"
                          : undefined,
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

              {showSubtaskBadge && node.totalDescendants > 0 && (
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

              {showDependencyBadges &&
                (() => {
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
                              color: monochromeBullets
                                ? "var(--text-4)"
                                : "rgba(239, 68, 68, 0.78)",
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

              {showContextBadge &&
                (() => {
                  if (groupByMode === "context") {
                    return null;
                  }
                  const multiLabels = getTaskContextLabels?.(task);
                  const labels =
                    multiLabels && multiLabels.length > 0
                      ? multiLabels
                      : (() => {
                          const single = getTaskContextLabel?.(task);
                          return single ? [single] : [];
                        })();
                  if (labels.length === 0) {
                    return null;
                  }
                  const badgeStyle: React.CSSProperties = {
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "1px 6px",
                    borderRadius: 4,
                    backgroundColor: "rgba(255, 255, 255, 0.04)",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    fontSize: "var(--fs-meta)",
                    color: "var(--text-4)",
                    flexShrink: 0,
                    whiteSpace: "nowrap",
                  };
                  if (labels.length <= 3) {
                    return (
                      <>
                        {labels.map((lbl) => (
                          <span key={lbl} style={badgeStyle}>
                            <KIND_ICONS.context size={12} />
                            <span>{lbl}</span>
                          </span>
                        ))}
                      </>
                    );
                  }
                  const firstTwo = labels.slice(0, 2);
                  const remaining = labels.slice(2);
                  return (
                    <>
                      {firstTwo.map((lbl) => (
                        <span key={lbl} style={badgeStyle}>
                          <KIND_ICONS.context size={12} />
                          <span>{lbl}</span>
                        </span>
                      ))}
                      <Tooltip title={labels.join(", ")}>
                        <span style={{ ...badgeStyle, cursor: "default" }}>
                          <span>+{remaining.length}</span>
                        </span>
                      </Tooltip>
                    </>
                  );
                })()}

              {getTaskAvailability?.(task) === "deferred" &&
                task.deferUntil && (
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

            {!isEditing && (
              <div
                className="realm-row-actions"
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
                {onUpdateDescription && (
                  <Tooltip
                    title={hasNote ? "Edit description" : "Add description"}
                  >
                    <button
                      type="button"
                      aria-label={`${hasNote ? "Edit" : "Add"} description for ${task.code}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingNoteCaretOffset(null);
                        setEditingNoteRowId(task.id);
                        setEditingNoteValue(task.description ?? "");
                      }}
                      style={actionBtnStyle}
                    >
                      <IconDescription size={14} />
                    </button>
                  </Tooltip>
                )}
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

          {showNotes && (hasNote || isEditingNote) && (
            <div
              style={{
                paddingLeft:
                  inlineGutterWidth +
                  row.depth * indentPx +
                  OUTLINER_CARET_WIDTH +
                  (compact ? 6 : 8) +
                  20 +
                  (compact ? 6 : 8),
                paddingRight: 16,
                paddingBottom: 6,
                marginTop: -2,
              }}
            >
              {isEditingNote ? (
                <Input.TextArea
                  autoFocus
                  autoSize={{ minRows: 1, maxRows: 4 }}
                  aria-label={`Inline description for ${task.code}`}
                  value={editingNoteValue}
                  onFocus={(e) => {
                    const pos =
                      editingNoteCaretOffset ?? e.currentTarget.value.length;
                    const clamped = Math.max(
                      0,
                      Math.min(pos, e.currentTarget.value.length),
                    );
                    e.currentTarget.setSelectionRange(clamped, clamped);
                  }}
                  onChange={(e) => setEditingNoteValue(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      setEditingNoteRowId(null);
                      setEditingNoteCaretOffset(null);
                    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      e.stopPropagation();
                      commitNote();
                    }
                  }}
                  onBlur={commitNote}
                  style={{
                    fontSize: "var(--fs-control)",
                    lineHeight: "20px",
                    color: "var(--text-body)",
                    padding: "2px 4px",
                    backgroundColor: "rgba(255, 255, 255, 0.03)",
                    borderColor: "rgba(255, 255, 255, 0.14)",
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="realm-inline-note"
                  onClick={(e) => {
                    if (onUpdateDescription) {
                      e.stopPropagation();
                      const offset = getClickCharOffset(
                        e.currentTarget,
                        e.clientX,
                        e.clientY,
                      );
                      setEditingNoteCaretOffset(offset);
                      setEditingNoteRowId(task.id);
                      setEditingNoteValue(task.description ?? "");
                    }
                  }}
                  style={{
                    width: "100%",
                    border: "none",
                    background: "transparent",
                    padding: 0,
                    textAlign: "left",
                    fontSize: "var(--fs-control)",
                    lineHeight: "20px",
                    color: "var(--text-body)",
                    whiteSpace: "pre-line",
                    wordBreak: "break-word",
                    cursor: onUpdateDescription ? "text" : "pointer",
                  }}
                >
                  {trimmedNote}
                </button>
              )}
            </div>
          )}
        </div>
      );
    },
  };
}
