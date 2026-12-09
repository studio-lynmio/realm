import { useDraggable, useDroppable } from "@dnd-kit/core";
import { DotsSixVertical } from "@phosphor-icons/react";
import { flexRender, type Row } from "@tanstack/react-table";
import { Dropdown, Input, type MenuProps } from "antd";
import { Fragment, useState } from "react";
import {
  InlineTaskComposer,
  type InlineTaskDraft,
} from "../InlineTaskComposer";
import { REALM_PALETTE } from "../theme";
import { getClickCharOffset } from "./outlinerColumns";
import {
  type DropZone,
  OUTLINER_CARET_WIDTH,
  OUTLINER_GUTTER_WIDTH,
  type OutlinerTaskItem,
  type OutlinerTreeNode,
} from "./outlinerTypes";

export function DragHandleButton({
  taskId,
  taskCode,
}: {
  taskId: string;
  taskCode: string;
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: `task:${taskId}`,
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      aria-label={`Drag ${taskCode}`}
      className="realm-drag-handle"
      {...attributes}
      {...listeners}
      onClick={(e) => e.stopPropagation()}
    >
      <DotsSixVertical size={13} weight="bold" />
    </button>
  );
}

export function OutlinerRow<TTask extends OutlinerTaskItem>({
  row,
  compact,
  dropZone,
  addingUnderId,
  isEditing,
  showNotes,
  hasGutter,
  isEditingNote,
  editingNoteValue,
  editingNoteCaretOffset,
  canEditDescription,
  onStartEditNote,
  onChangeEditingNoteValue,
  onCommitEditNote,
  onCancelEditNote,
  composerVisibleFields,
  composerFieldOptions,
  onChangeComposerFields,
  taskTypeOptions,
  contextOptions,
  contextMenu,
  contextTopActions,
  insetGutter,
  onOpenDetail,
  onSubmitQuickSubtask,
  onCancelQuickSubtask,
}: {
  row: Row<OutlinerTreeNode<TTask>>;
  compact: boolean;
  dropZone: DropZone | null;
  addingUnderId: string | null;
  isEditing: boolean;
  showNotes: boolean;
  hasGutter: boolean;
  isEditingNote: boolean;
  editingNoteValue: string;
  editingNoteCaretOffset: number | null;
  canEditDescription: boolean;
  onStartEditNote: (task: TTask, caretOffset: number | null) => void;
  onChangeEditingNoteValue: (val: string) => void;
  onCommitEditNote: (task: TTask) => void;
  onCancelEditNote: () => void;
  composerVisibleFields: readonly string[];
  composerFieldOptions: ReadonlyArray<{ key: string; label: string }>;
  onChangeComposerFields?: ((keys: string[]) => void) | undefined;
  taskTypeOptions?: readonly string[] | undefined;
  contextOptions?: ReadonlyArray<{ id: string; label: string }> | undefined;
  contextMenu: MenuProps;
  contextTopActions: ReadonlyArray<{
    key: string;
    label: string;
    onClick: () => void;
  }>;
  insetGutter?: boolean;
  onOpenDetail: (task: TTask) => void;
  onSubmitQuickSubtask: (task: TTask, draft: InlineTaskDraft) => Promise<void>;
  onCancelQuickSubtask: () => void;
}) {
  const task = row.original.task;
  const [ctxOpen, setCtxOpen] = useState(false);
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

  const cellPadding = compact ? "2px 4px" : "3px 8px";
  const indentPx = compact ? 16 : 20;
  const trimmedNote = task.description?.trim() ?? "";
  const hasNote = trimmedNote.length > 0;
  const showNoteRow = showNotes && (hasNote || isEditingNote);
  const inlineGutterWidth =
    insetGutter && hasGutter ? OUTLINER_GUTTER_WIDTH : 0;

  return (
    <Fragment>
      <Dropdown
        trigger={["contextMenu"]}
        open={ctxOpen}
        onOpenChange={setCtxOpen}
        menu={contextMenu}
        {...(contextTopActions.length > 0
          ? {
              popupRender: (originNode) => (
                <div className="realm-ctx-popup">
                  <div className="realm-ctx-top-bar">
                    {contextTopActions.map((act) => (
                      <button
                        key={act.key}
                        type="button"
                        className="realm-ctx-top-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          act.onClick();
                          setCtxOpen(false);
                        }}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                  {originNode}
                </div>
              ),
            }
          : {})}
      >
        <tr
          ref={setNodeRef}
          onContextMenu={(e) => {
            e.stopPropagation();
          }}
          className={[
            "realm-outliner-row",
            compact ? "realm-outliner-row--compact" : "",
            isEditing ? "realm-outliner-row--editing" : "",
            showNoteRow ? "realm-outliner-row--has-note" : "",
            dropZone === "inside" ? "realm-outliner-row--drop-inside" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          style={dropBoxShadow ? { boxShadow: dropBoxShadow } : undefined}
        >
          {row.getVisibleCells().map((cell) => {
            const isNameCell = cell.column.id === "name";
            return (
              <td
                key={cell.id}
                className={
                  isNameCell
                    ? !isEditing
                      ? "realm-name-cell"
                      : undefined
                    : "realm-outliner-cell"
                }
                onClick={
                  isNameCell && !isEditing
                    ? () => {
                        if (
                          typeof window !== "undefined" &&
                          window.getSelection()?.toString()
                        ) {
                          return;
                        }
                        onOpenDetail(task);
                      }
                    : undefined
                }
                onKeyDown={
                  isNameCell && !isEditing
                    ? (e) => {
                        if (
                          e.target === e.currentTarget &&
                          (e.key === "Enter" || e.key === " ")
                        ) {
                          e.preventDefault();
                          onOpenDetail(task);
                        }
                      }
                    : undefined
                }
                style={{
                  padding: isNameCell ? cellPadding : 0,
                  ...(isNameCell
                    ? {
                        paddingLeft: 0,
                        position: "sticky" as const,
                        left: insetGutter ? 0 : OUTLINER_GUTTER_WIDTH,
                        zIndex: 2,
                        backgroundColor: compact ? "#111111" : "#0c0c0c",
                      }
                    : {}),
                  verticalAlign: "top",
                  ...(isNameCell
                    ? { cursor: isEditing ? "default" : "pointer" }
                    : {}),
                }}
              >
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </td>
            );
          })}
        </tr>
      </Dropdown>
      {showNoteRow && (
        <tr className="realm-outliner-note-row">
          <td
            colSpan={row.getVisibleCells().length}
            style={{
              position: "relative",
              padding: 0,
              paddingLeft:
                inlineGutterWidth +
                row.depth * indentPx +
                OUTLINER_CARET_WIDTH +
                (compact ? 6 : 8) +
                20 +
                (compact ? 6 : 8),
              paddingRight: 16,
              paddingBottom: compact ? 6 : 7,
            }}
          >
            {row.depth > 0 &&
              Array.from({ length: row.depth }, (_, i) => i).map(
                (depthLevel) => (
                  <span
                    key={`${task.id}-note-guide-${depthLevel}`}
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      left:
                        inlineGutterWidth +
                        depthLevel * indentPx +
                        OUTLINER_CARET_WIDTH +
                        (compact ? 6 : 8) +
                        10,
                      top: -2,
                      bottom: -2,
                      width: 1,
                      backgroundColor: "rgba(255, 255, 255, 0.08)",
                      pointerEvents: "none",
                    }}
                  />
                ),
              )}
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
                onChange={(e) => onChangeEditingNoteValue(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    onCancelEditNote();
                  } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    e.stopPropagation();
                    onCommitEditNote(task);
                  }
                }}
                onBlur={() => onCommitEditNote(task)}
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
                  if (canEditDescription) {
                    e.stopPropagation();
                    const offset = getClickCharOffset(
                      e.currentTarget,
                      e.clientX,
                      e.clientY,
                    );
                    onStartEditNote(task, offset);
                  } else {
                    onOpenDetail(task);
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
                  cursor: canEditDescription ? "text" : "pointer",
                }}
              >
                {trimmedNote}
              </button>
            )}
          </td>
        </tr>
      )}
      {addingUnderId === task.id &&
        (() => {
          const childGlyphX =
            (row.depth + 1) * indentPx +
            OUTLINER_CARET_WIDTH +
            (compact ? 6 : 8);
          const subtaskComposerPadLeft = Math.max(0, childGlyphX - 11);
          return (
            <tr
              style={{
                borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
                backgroundColor: REALM_PALETTE.bgBase,
              }}
            >
              <td
                colSpan={row.getVisibleCells().length}
                style={{
                  padding: compact ? "4px 6px" : "6px 10px",
                  paddingLeft: subtaskComposerPadLeft,
                }}
              >
                <InlineTaskComposer
                  defaultContextId={task.contextId}
                  contextOptions={contextOptions}
                  visibleFields={composerVisibleFields}
                  fieldOptions={composerFieldOptions}
                  onChangeVisibleFields={onChangeComposerFields}
                  {...(taskTypeOptions ? { taskTypeOptions } : {})}
                  placeholder="Add subtask... (Enter to save, Esc to cancel)"
                  onSubmit={(draft) => onSubmitQuickSubtask(task, draft)}
                  onCancel={onCancelQuickSubtask}
                />
              </td>
            </tr>
          );
        })()}
    </Fragment>
  );
}
