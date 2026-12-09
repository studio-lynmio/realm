import { useDraggable, useDroppable } from "@dnd-kit/core";
import { DotsSixVertical } from "@phosphor-icons/react";
import { flexRender, type Row } from "@tanstack/react-table";
import { Dropdown, type MenuProps } from "antd";
import { Fragment, useState } from "react";
import {
  InlineTaskComposer,
  type InlineTaskDraft,
} from "../InlineTaskComposer";
import { REALM_PALETTE } from "../theme";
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
