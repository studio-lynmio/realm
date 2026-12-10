import { DndContext, pointerWithin } from "@dnd-kit/core";
import { Button } from "antd";
import { useCallback, useMemo, useRef, useState } from "react";
import type { InlineTaskDraft } from "../InlineTaskComposer";
import { formatScheduleSummary } from "../SchedulePopover";
import { REALM_PALETTE } from "../theme";
import { OutlinerBulkBar } from "./OutlinerBulkBar";
import { OutlinerGroupHeader } from "./OutlinerGroupHeader";
import { OutlinerGroupTable } from "./OutlinerGroupTable";
import {
  buildPlacementMapForGroups,
  computeOutlinerColumnWidths,
  computeOutlinerTableMinWidth,
  DEFAULT_COMPOSER_FIELD_OPTIONS,
  DEFAULT_COMPOSER_VISIBLE_FIELDS,
  getOutlinerGlyphOffset,
  OUTLINER_GUTTER_WIDTH,
  type OutlinerGroup,
  type OutlinerTaskItem,
  type OutlinerTreeNode,
  type TaskOutlinerTableProps,
} from "./outlinerTypes";
import {
  collectTaskIdsFromNodes,
  filterOutlinerGroups,
  OutlinerGroupAddRow,
  OutlinerTableHeader,
  useOutlinerColumnState,
} from "./useOutlinerColumnState";
import { OutlinerDragOverlay, useOutlinerDnd } from "./useOutlinerDnd";

export type {
  OutlinerGroup,
  OutlinerTaskItem,
  OutlinerTreeNode,
  TaskOutlinerTableProps,
};

export function TaskOutlinerTable<TTask extends OutlinerTaskItem>(
  props: TaskOutlinerTableProps<TTask> & {
    onClearGlobalFilter?: (() => void) | undefined;
  },
) {
  const {
    groups,
    showGroupHeaders = true,
    groupByMode = "status",
    compact = false,
    rootTaskId = null,
    getTaskActions,
    onTaskAction,
    getTaskContextLabel,
    getTaskContextLabels,
    getTaskOwnerLabel,
    isDescendant,
    composerVisibleFields = DEFAULT_COMPOSER_VISIBLE_FIELDS,
    composerFieldOptions = DEFAULT_COMPOSER_FIELD_OPTIONS,
    onChangeComposerFields,
    taskTypeOptions,
    defaultContextId,
    contextOptions,
    onToggleArchive,
    onDeleteTask,
    onToggleSelectTask,
    onCreateTaskInGroup,
    onTransitionStatus,
    onChangePriority,
    onUpdateSchedule,
    onMoveTask,
    onAssignTaskContext,
    ownerDisplayMode,
    globalFilter,
    onGlobalFilterChange,
    onClearGlobalFilter,
    onBatchAction,
    monochromeBullets,
    visibleColumns,
    alignGlyphToCss,
    resolveTaskExternalLinks,
    enableColumnCustomization = false,
    sizingResetRevision,
  } = props;

  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const [addingGroupKey, setAddingGroupKey] = useState<string | null>(null);

  const placementMap = useMemo(
    () => buildPlacementMapForGroups(groups, rootTaskId),
    [groups, rootTaskId],
  );

  const {
    sensors,
    activeTask,
    dropIndicator,
    overGroupKey,
    dropHint,
    handleDragStart,
    handleDragMove,
    handleDragOver,
    handleDragEnd,
    handleDragCancel,
  } = useOutlinerDnd({
    placementMap,
    showGroupHeaders,
    groupByMode,
    onAssignTaskContext,
    onTransitionStatus,
    onMoveTask,
    isDescendant,
  });

  const {
    tableState,
    canCustomizeColumns,
    visibleHeaderCols,
    getHeaderTitle,
    reorderColumns,
    setColumnWidth,
    resetColumnWidth,
  } = useOutlinerColumnState({
    visibleColumns,
    enableColumnCustomization,
    globalFilter,
    sizingResetRevision,
  });

  const colWidths = useMemo(
    () =>
      computeOutlinerColumnWidths({
        groups,
        compact,
        formatDatesText: (task) =>
          formatScheduleSummary({
            deferUntil: task.deferUntil ?? null,
            plannedAt: task.plannedAt ?? null,
            dueAt: task.dueAt ?? null,
            estimatedHours: task.estimatedHours ?? null,
          }).text ?? "",
        ...(resolveTaskExternalLinks ? { resolveTaskExternalLinks } : {}),
        ...(getTaskOwnerLabel ? { getTaskOwnerLabel } : {}),
        ...(ownerDisplayMode ? { ownerDisplayMode } : {}),
      }),
    [
      groups,
      compact,
      resolveTaskExternalLinks,
      getTaskOwnerLabel,
      ownerDisplayMode,
    ],
  );

  const hasGutter = Boolean(onMoveTask || onToggleSelectTask);
  const insetGutter = hasGutter;
  const gutterOffset = insetGutter ? OUTLINER_GUTTER_WIDTH : 0;
  const glyphOffset = getOutlinerGlyphOffset(compact, hasGutter);
  const alignOffsetPx = glyphOffset + gutterOffset;
  const alignWrapperStyle = {
    overflowX: "auto" as const,
    overscrollBehaviorX: "contain" as const,
    ...(alignGlyphToCss
      ? {
          marginLeft: `calc(${alignGlyphToCss} - ${alignOffsetPx}px)`,
          width: `calc(100% - (${alignGlyphToCss} - ${alignOffsetPx}px))`,
        }
      : {}),
  };

  const tableMinWidth = useMemo(
    () =>
      computeOutlinerTableMinWidth({
        visibleColumnIds: visibleHeaderCols,
        colWidths,
        columnSizing: tableState.columnSizing,
        compact,
      }),
    [visibleHeaderCols, colWidths, tableState.columnSizing, compact],
  );

  const allVisibleIds = useMemo(
    () => groups.flatMap((g) => collectTaskIdsFromNodes(g.nodes)),
    [groups],
  );

  const lastSelectedIdRef = useRef<string | null>(null);

  const handleSelectRow = useCallback(
    (task: TTask, shiftKey?: boolean) => {
      if (shiftKey && lastSelectedIdRef.current) {
        tableState.selectRange(
          lastSelectedIdRef.current,
          task.id,
          allVisibleIds,
        );
      } else {
        tableState.toggleRowSelection(task.id);
        lastSelectedIdRef.current = task.id;
      }
      onToggleSelectTask?.(task);
    },
    [tableState, allVisibleIds, onToggleSelectTask],
  );

  const effectiveGlobalFilter =
    (globalFilter !== undefined ? globalFilter : tableState.globalFilter) ?? "";

  const handleClearFilter = () => {
    tableState.setGlobalFilter("");
    onGlobalFilterChange?.("");
    onClearGlobalFilter?.();
  };

  const matchingGroups = useMemo(
    () =>
      filterOutlinerGroups(
        groups,
        effectiveGlobalFilter,
        getTaskOwnerLabel,
        getTaskContextLabel,
        getTaskContextLabels,
      ),
    [
      groups,
      effectiveGlobalFilter,
      getTaskOwnerLabel,
      getTaskContextLabel,
      getTaskContextLabels,
    ],
  );

  if (groups.length === 0 && !effectiveGlobalFilter.trim()) {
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

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div
        data-testid="task-outliner-table"
        style={{
          display: "flex",
          flexDirection: "column",
          ...alignWrapperStyle,
        }}
      >
        <OutlinerTableHeader
          visibleHeaderCols={visibleHeaderCols}
          tableState={tableState}
          colWidths={colWidths}
          compact={compact}
          tableMinWidth={tableMinWidth}
          insetGutter={insetGutter}
          gutterOffset={gutterOffset}
          glyphOffset={glyphOffset}
          canCustomizeColumns={canCustomizeColumns}
          ownerDisplayMode={ownerDisplayMode}
          getHeaderTitle={getHeaderTitle}
          reorderColumns={reorderColumns}
          setColumnWidth={setColumnWidth}
          resetColumnWidth={resetColumnWidth}
        />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: compact ? 12 : 20,
            marginTop: compact ? 6 : 10,
          }}
        >
          {effectiveGlobalFilter.trim() && matchingGroups.length === 0 ? (
            <div
              data-testid="outliner-search-empty-state"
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
              <div
                style={{ fontSize: "var(--fs-body)", color: "var(--text-2)" }}
              >
                No tasks match &apos;{effectiveGlobalFilter.trim()}&apos;
              </div>
              <Button size="small" onClick={handleClearFilter}>
                Clear search
              </Button>
            </div>
          ) : (
            matchingGroups.map((group) => {
              const isCollapsed = Boolean(collapsedGroups[group.key]);
              const submitGroupTask = async (draft: InlineTaskDraft) => {
                if (!onCreateTaskInGroup) {
                  setAddingGroupKey(null);
                  return;
                }
                await onCreateTaskInGroup(group.key, draft.title, draft);
                setAddingGroupKey(null);
              };

              const groupTaskIds = collectTaskIdsFromNodes(group.nodes);

              return (
                <div key={group.key} className="realm-outliner-group">
                  {showGroupHeaders && (
                    <OutlinerGroupHeader
                      group={group}
                      groupByMode={groupByMode}
                      isCollapsed={isCollapsed}
                      droppableEnabled={groupByMode === "status"}
                      isOver={overGroupKey === group.key}
                      leftInset={gutterOffset}
                      insetGutter={insetGutter}
                      isGroupFullySelected={tableState.isGroupFullySelected(
                        groupTaskIds,
                      )}
                      isGroupPartiallySelected={tableState.isGroupPartiallySelected(
                        groupTaskIds,
                      )}
                      onToggleGroupSelection={() =>
                        tableState.toggleGroupSelection(groupTaskIds)
                      }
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
                            },
                          }
                        : {})}
                    />
                  )}
                  {!isCollapsed && (
                    <>
                      <OutlinerGroupTable
                        {...props}
                        nodes={group.nodes}
                        compact={compact}
                        tableMinWidth={tableMinWidth}
                        colWidths={colWidths}
                        insetGutter={insetGutter}
                        composerVisibleFields={composerVisibleFields}
                        composerFieldOptions={composerFieldOptions}
                        columnVisibility={tableState.columnVisibility}
                        columnOrder={tableState.columnOrder}
                        columnSizing={tableState.columnSizing}
                        columnPinning={tableState.columnPinning}
                        sorting={tableState.sorting}
                        globalFilter={effectiveGlobalFilter}
                        rowSelection={tableState.rowSelection}
                        onRowSelectionChange={tableState.setRowSelection}
                        onSortingChange={tableState.setSorting}
                        onSelectRow={handleSelectRow}
                        dndEnabled={Boolean(onMoveTask)}
                        dropIndicator={dropIndicator}
                      />
                      {onCreateTaskInGroup &&
                        showGroupHeaders &&
                        !effectiveGlobalFilter.trim() && (
                          <OutlinerGroupAddRow
                            isAdding={addingGroupKey === group.key}
                            groupKey={group.key}
                            groupByMode={groupByMode}
                            gutterOffset={gutterOffset}
                            glyphOffset={glyphOffset}
                            defaultContextId={defaultContextId}
                            contextOptions={contextOptions}
                            composerVisibleFields={composerVisibleFields}
                            composerFieldOptions={composerFieldOptions}
                            onChangeComposerFields={onChangeComposerFields}
                            taskTypeOptions={taskTypeOptions}
                            monochromeBullets={monochromeBullets}
                            onStartAdd={() => setAddingGroupKey(group.key)}
                            onCancel={() => setAddingGroupKey(null)}
                            onSubmit={submitGroupTask}
                          />
                        )}
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
        {(!onToggleSelectTask || onBatchAction) && (
          <OutlinerBulkBar
            selectedIds={tableState.selectedIds}
            onClearSelection={tableState.clearSelection}
            placementMap={placementMap}
            getTaskActions={getTaskActions}
            onBatchAction={onBatchAction}
            onTaskAction={onTaskAction}
            onChangePriority={onChangePriority}
            onUpdateSchedule={onUpdateSchedule}
            onAssignTaskContext={onAssignTaskContext}
            onToggleArchive={onToggleArchive}
            onDeleteTask={onDeleteTask}
            contextOptions={contextOptions}
          />
        )}
      </div>
      <OutlinerDragOverlay activeTask={activeTask} dropHint={dropHint} />
    </DndContext>
  );
}
