import { Plus } from "@phosphor-icons/react";
import { Button } from "antd";
import { useEffect, useMemo } from "react";
import {
  InlineTaskComposer,
  type InlineTaskDraft,
} from "../InlineTaskComposer";
import {
  OUTLINER_GUTTER_WIDTH,
  type OutlinerColumnWidths,
  type OutlinerGroup,
  type OutlinerTaskItem,
  type OutlinerTreeNode,
} from "./outlinerTypes";
import {
  DEFAULT_OUTLINER_COLUMN_ORDER,
  OUTLINER_COLUMN_SIZING_STORAGE_KEY,
  type OutlinerTableStateResult,
  useOutlinerTableState,
} from "./useOutlinerTableState";

export interface UseOutlinerColumnStateParams {
  visibleColumns?: readonly string[] | undefined;
  enableColumnCustomization?: boolean | undefined;
  globalFilter?: string | undefined;
  sizingResetRevision?: number | undefined;
}

export function useOutlinerColumnState({
  visibleColumns,
  enableColumnCustomization = false,
  globalFilter,
  sizingResetRevision,
}: UseOutlinerColumnStateParams) {
  const tableState = useOutlinerTableState({
    ...(visibleColumns !== undefined ? { visibleColumns } : {}),
    defaultColumnOrder: DEFAULT_OUTLINER_COLUMN_ORDER,
    storageKey: enableColumnCustomization
      ? OUTLINER_COLUMN_SIZING_STORAGE_KEY
      : null,
    initialColumnPinning: { left: ["name"], right: [] },
    sizingResetRevision,
  });

  useEffect(() => {
    if (
      globalFilter !== undefined &&
      globalFilter !== tableState.globalFilter
    ) {
      tableState.setGlobalFilter(globalFilter);
    }
  }, [globalFilter, tableState.globalFilter, tableState.setGlobalFilter]);

  const visibleHeaderCols = useMemo(
    () =>
      tableState.columnOrder.filter(
        (colId) => tableState.columnVisibility[colId] !== false,
      ),
    [tableState.columnOrder, tableState.columnVisibility],
  );

  const getHeaderTitle = (colId: string): string => {
    switch (colId) {
      case "name":
        return "Task";
      case "actions":
        return "More Actions";
      case "owner":
        return "Owner";
      case "status":
        return "Status";
      case "priority":
        return "Priority";
      case "dates":
        return "Dates";
      case "estimate":
        return "Estimate";
      case "source":
        return "Source";
      default:
        return colId;
    }
  };

  const reorderColumns = (sourceColId: string, targetColId: string) => {
    if (!enableColumnCustomization) return;
    tableState.reorderColumns(sourceColId, targetColId);
  };

  const setColumnWidth = (colId: string, newWidth: number) => {
    if (!enableColumnCustomization) return;
    tableState.setColumnSizing((prev) => ({
      ...prev,
      [colId]: newWidth,
    }));
  };

  const resetColumnWidth = (colId: string) => {
    if (!enableColumnCustomization) return;
    tableState.resetColumnSizing(colId);
  };

  return {
    tableState,
    canCustomizeColumns: enableColumnCustomization,
    visibleHeaderCols,
    getHeaderTitle,
    reorderColumns,
    setColumnWidth,
    resetColumnWidth,
  };
}

export interface OutlinerTableHeaderProps {
  visibleHeaderCols: readonly string[];
  tableState: OutlinerTableStateResult;
  colWidths: OutlinerColumnWidths;
  compact: boolean;
  insetGutter: boolean;
  gutterOffset: number;
  glyphOffset: number;
  canCustomizeColumns: boolean;
  tableMinWidth?: number | undefined;
  ownerDisplayMode?: "avatar_only" | "avatar_name" | undefined;
  getHeaderTitle: (colId: string) => string;
  reorderColumns: (sourceColId: string, targetColId: string) => void;
  setColumnWidth: (colId: string, width: number) => void;
  resetColumnWidth: (colId: string) => void;
}

export function OutlinerTableHeader({
  visibleHeaderCols,
  tableState,
  colWidths,
  compact,
  insetGutter,
  gutterOffset,
  glyphOffset,
  canCustomizeColumns,
  tableMinWidth,
  ownerDisplayMode,
  getHeaderTitle,
  reorderColumns,
  setColumnWidth,
  resetColumnWidth,
}: OutlinerTableHeaderProps) {
  return (
    <div
      style={{
        position: "sticky",
        top: 0,
        zIndex: 5,
        backgroundColor: compact ? "#111111" : "#0c0c0c",
        borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
        ...(tableMinWidth ? { minWidth: tableMinWidth } : {}),
      }}
    >
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          tableLayout: "fixed",
          ...(tableMinWidth ? { minWidth: tableMinWidth } : {}),
        }}
      >
        <colgroup>
          {visibleHeaderCols.map((colId) => {
            const sizingWidth = tableState.columnSizing[colId];
            const defaultWidth = (
              colWidths as unknown as Record<string, number>
            )[colId];
            const width = sizingWidth ?? defaultWidth;
            return (
              <col
                key={colId}
                style={{
                  width: colId === "name" ? undefined : (width ?? 100),
                }}
              />
            );
          })}
        </colgroup>
        <thead>
          <tr
            style={{
              color: "var(--text-3)",
              fontSize: "var(--fs-pill)",
              fontWeight: 500,
              textAlign: "left",
            }}
          >
            {visibleHeaderCols.map((colId) => {
              const isName = colId === "name";
              const isSortable =
                canCustomizeColumns && !isName && colId !== "source";
              const sortEntry = tableState.sorting.find(
                (s: { id: string; desc: boolean }) => s.id === colId,
              );
              const isPinned = isName;
              const sortIndicator = sortEntry
                ? sortEntry.desc
                  ? " ↓"
                  : " ↑"
                : null;

              const isCenterAligned =
                colId === "owner" && ownerDisplayMode !== "avatar_name";

              return (
                <th
                  key={colId}
                  draggable={canCustomizeColumns && !isPinned}
                  onDragStart={(e) => {
                    if (!canCustomizeColumns || isPinned) return;
                    e.dataTransfer.setData("text/plain", colId);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => {
                    if (!canCustomizeColumns || isPinned) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                  }}
                  onDrop={(e) => {
                    if (!canCustomizeColumns || isPinned) return;
                    const sourceColId = e.dataTransfer.getData("text/plain");
                    if (
                      sourceColId &&
                      sourceColId !== "name" &&
                      sourceColId !== colId
                    ) {
                      reorderColumns(sourceColId, colId);
                    }
                  }}
                  onClick={(e) => {
                    if (isSortable && canCustomizeColumns) {
                      tableState.cycleColumnSort(colId, e.shiftKey);
                    }
                  }}
                  style={{
                    position: isPinned ? "sticky" : "relative",
                    left: isPinned ? 0 : undefined,
                    zIndex: isPinned ? 3 : 1,
                    backgroundColor: isPinned
                      ? compact
                        ? "#111111"
                        : "#0c0c0c"
                      : undefined,
                    padding: compact ? "4px 8px" : "5px 8px",
                    paddingLeft: isName
                      ? gutterOffset + glyphOffset
                      : compact
                        ? 8
                        : 12,
                    fontWeight: 500,
                    cursor: isSortable ? "pointer" : "default",
                    userSelect: "none",
                    textAlign: isCenterAligned ? "center" : "left",
                  }}
                >
                  <span
                    style={{
                      display: isCenterAligned ? "inline-flex" : undefined,
                      alignItems: isCenterAligned ? "center" : undefined,
                      justifyContent: isCenterAligned ? "center" : undefined,
                    }}
                  >
                    {getHeaderTitle(colId)}
                    {sortIndicator && (
                      <span
                        style={{
                          color: "var(--accent, #a78bfa)",
                          fontWeight: 600,
                        }}
                      >
                        {sortIndicator}
                      </span>
                    )}
                  </span>
                  {canCustomizeColumns && (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={`Resize column ${colId}`}
                      className="realm-col-resizer"
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        const startX = e.clientX;
                        const currentWidth =
                          tableState.columnSizing[colId] ??
                          (colWidths as unknown as Record<string, number>)[
                            colId
                          ] ??
                          100;
                        const handleMouseMove = (moveEvent: MouseEvent) => {
                          const deltaX = moveEvent.clientX - startX;
                          const newWidth = Math.max(
                            isName ? (compact ? 320 : 360) : 48,
                            currentWidth + deltaX,
                          );
                          setColumnWidth(colId, newWidth);
                        };
                        const handleMouseUp = () => {
                          window.removeEventListener(
                            "mousemove",
                            handleMouseMove,
                          );
                          window.removeEventListener("mouseup", handleMouseUp);
                        };
                        window.addEventListener("mousemove", handleMouseMove);
                        window.addEventListener("mouseup", handleMouseUp);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        resetColumnWidth(colId);
                      }}
                      style={{
                        position: "absolute",
                        right: 0,
                        top: 0,
                        bottom: 0,
                        width: 6,
                        cursor: "col-resize",
                        userSelect: "none",
                        touchAction: "none",
                        zIndex: 2,
                        background: "transparent",
                        border: "none",
                        padding: 0,
                      }}
                    />
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
      </table>
    </div>
  );
}

export function collectTaskIdsFromNodes<TTask extends OutlinerTaskItem>(
  nodes: readonly OutlinerTreeNode<TTask>[],
): string[] {
  const ids: string[] = [];
  function walk(items: readonly OutlinerTreeNode<TTask>[]) {
    for (const item of items) {
      ids.push(item.task.id);
      if (item.subRows && item.subRows.length > 0) {
        walk(item.subRows);
      }
    }
  }
  walk(nodes);
  return ids;
}

export function filterOutlinerGroups<TTask extends OutlinerTaskItem>(
  groups: readonly OutlinerGroup<TTask>[],
  filterText: string | undefined,
  getTaskOwnerLabel?: (task: TTask) => string | null,
  getTaskContextLabel?: (task: TTask) => string | null,
  getTaskContextLabels?: (task: TTask) => readonly string[],
): readonly OutlinerGroup<TTask>[] {
  if (!filterText || !filterText.trim()) {
    return groups;
  }
  const q = filterText.toLowerCase().trim();
  function matchesTask(task: OutlinerTaskItem): boolean {
    if (task.code?.toLowerCase().includes(q)) return true;
    if (task.name?.toLowerCase().includes(q)) return true;
    if (task.description?.toLowerCase().includes(q)) return true;
    if (task.faultName?.toLowerCase().includes(q)) return true;
    const owner = getTaskOwnerLabel ? getTaskOwnerLabel(task as TTask) : null;
    if (owner?.toLowerCase().includes(q)) return true;
    const ctx = getTaskContextLabel ? getTaskContextLabel(task as TTask) : null;
    if (ctx?.toLowerCase().includes(q)) return true;
    const ctxs = getTaskContextLabels
      ? getTaskContextLabels(task as TTask)
      : [];
    for (const c of ctxs) {
      if (c.toLowerCase().includes(q)) return true;
    }
    return false;
  }
  function matchesNode(node: OutlinerTreeNode<TTask>): boolean {
    if (matchesTask(node.task)) return true;
    if (node.subRows && node.subRows.length > 0) {
      return node.subRows.some(matchesNode);
    }
    return false;
  }
  return groups.filter((group) => group.nodes.some(matchesNode));
}

export interface OutlinerGroupAddRowProps {
  isAdding: boolean;
  groupKey: string;
  groupByMode: string;
  gutterOffset: number;
  glyphOffset: number;
  defaultContextId?: string | null | undefined;
  contextOptions?: ReadonlyArray<{ id: string; label: string }> | undefined;
  composerVisibleFields: readonly string[];
  composerFieldOptions: ReadonlyArray<{ key: string; label: string }>;
  onChangeComposerFields?: ((keys: string[]) => void) | undefined;
  taskTypeOptions?: readonly string[] | undefined;
  monochromeBullets?: boolean | undefined;
  onStartAdd: () => void;
  onCancel: () => void;
  onSubmit: (draft: InlineTaskDraft) => void;
}

export function OutlinerGroupAddRow({
  isAdding,
  groupKey,
  groupByMode,
  gutterOffset,
  glyphOffset,
  defaultContextId,
  contextOptions,
  composerVisibleFields,
  composerFieldOptions,
  onChangeComposerFields,
  taskTypeOptions,
  monochromeBullets,
  onStartAdd,
  onCancel,
  onSubmit,
}: OutlinerGroupAddRowProps) {
  return (
    <div
      style={{
        padding: "6px 10px",
        paddingLeft: gutterOffset + glyphOffset,
        borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
      }}
    >
      {isAdding ? (
        <InlineTaskComposer
          defaultStatus={groupByMode === "status" ? groupKey : "created"}
          defaultPriority={
            groupByMode === "priority" && groupKey !== "none"
              ? Number(groupKey)
              : null
          }
          defaultContextId={
            groupByMode === "context" && groupKey !== "__no_context__"
              ? groupKey
              : (defaultContextId ?? null)
          }
          contextOptions={contextOptions}
          visibleFields={composerVisibleFields}
          fieldOptions={composerFieldOptions}
          onChangeVisibleFields={onChangeComposerFields}
          {...(taskTypeOptions ? { taskTypeOptions } : {})}
          placeholder="Task name... (Enter to save, Esc to cancel)"
          onSubmit={onSubmit}
          onCancel={onCancel}
          monochrome={monochromeBullets}
        />
      ) : (
        <button
          type="button"
          className="realm-add-task-btn"
          onClick={onStartAdd}
        >
          <Plus size={12} weight="bold" />
          <span>Add Task</span>
        </button>
      )}
    </div>
  );
}

export function OutlinerFilterEmptyState({
  filter,
  compact,
  onClear,
}: {
  filter: string;
  compact: boolean;
  onClear: () => void;
}) {
  return (
    <div
      style={{
        padding: compact ? 24 : 48,
        textAlign: "center",
        color: "var(--text-3)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 12,
      }}
    >
      <div style={{ fontSize: "var(--fs-body)", color: "var(--text-2)" }}>
        No tasks match &ldquo;{filter}&rdquo;
      </div>
      <Button size="small" onClick={onClear}>
        Clear search
      </Button>
    </div>
  );
}
