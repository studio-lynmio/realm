import { DndContext, pointerWithin } from "@dnd-kit/core";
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
  OutlinerFilterEmptyState,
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
  props: TaskOutlinerTableProps<TTask>,
) {
  const {
    groups,
    showGroupHeaders = true,
    groupByMode = "status",
    compact = false,
    rootTaskId = null,
    getAllowedNextStatuses,
    getTaskActions,
    onTaskAction,
    getStatusStage,
    getTaskAvailability,
    getTaskDependencies,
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
    onUpdateSchedule,
    onMoveTask,
    onAssignTaskContext,
    onConvertTaskToContext,
    subtasksDisplayMode = "expanded",
    dimUnavailable = true,
    dimFinalized,
    ownerDisplayMode,
    globalFilter,
    onGlobalFilterChange,
    onBatchAction,
    showNotes = true,
    showDescriptions,
    showContextBadge,
    showDependencyBadges,
    showSubtaskBadge,
    monochromeBullets,
    visibleColumns,
    collapsedTaskIds,
    onToggleCollapseTask,
    onExpandSubtasks,
    onCollapseSubtasks,
    onUpdateDescription,
    alignGlyphToCss,
    externalLinkRules,
    onSaveExternalLinkRules,
    resolveTaskExternalLinks,
    resolveCandidateExternalLink,
    onSaveTaskExternalLinks,
    showActionTooltips,
    enableColumnCustomization = false,
    actionsColumnConfig,
    statusColumnConfig,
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
  const insetGutter = hasGutter && !alignGlyphToCss;
  const gutterOffset = insetGutter ? OUTLINER_GUTTER_WIDTH : 0;
  const glyphOffset = getOutlinerGlyphOffset(compact, hasGutter);
  const alignWrapperStyle = {
    overflowX: "auto" as const,
    ...(alignGlyphToCss
      ? {
          marginLeft: `calc(${alignGlyphToCss} - ${glyphOffset + OUTLINER_GUTTER_WIDTH}px)`,
          width: `calc(100% - (${alignGlyphToCss} - ${glyphOffset + OUTLINER_GUTTER_WIDTH}px))`,
          paddingLeft: OUTLINER_GUTTER_WIDTH,
        }
      : {}),
  };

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

  const matchingGroups = useMemo(
    () =>
      filterOutlinerGroups(
        groups,
        tableState.globalFilter,
        getTaskOwnerLabel,
        getTaskContextLabel,
        getTaskContextLabels,
      ),
    [
      groups,
      tableState.globalFilter,
      getTaskOwnerLabel,
      getTaskContextLabel,
      getTaskContextLabels,
    ],
  );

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
          insetGutter={insetGutter}
          gutterOffset={gutterOffset}
          glyphOffset={glyphOffset}
          canCustomizeColumns={canCustomizeColumns}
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
          {tableState.globalFilter?.trim() && matchingGroups.length === 0 ? (
            <OutlinerFilterEmptyState
              filter={tableState.globalFilter}
              compact={compact}
              onClear={() => {
                tableState.setGlobalFilter("");
                onGlobalFilterChange?.("");
              }}
            />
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
                        nodes={group.nodes}
                        compact={compact}
                        colWidths={colWidths}
                        insetGutter={insetGutter}
                        columnVisibility={tableState.columnVisibility}
                        columnOrder={tableState.columnOrder}
                        columnSizing={tableState.columnSizing}
                        columnPinning={tableState.columnPinning}
                        sorting={tableState.sorting}
                        globalFilter={tableState.globalFilter}
                        rowSelection={tableState.rowSelection}
                        onRowSelectionChange={tableState.setRowSelection}
                        onSortingChange={tableState.setSorting}
                        onSelectRow={handleSelectRow}
                        dimFinalized={dimFinalized}
                        ownerDisplayMode={ownerDisplayMode}
                        subtasksDisplayMode={subtasksDisplayMode}
                        dimUnavailable={dimUnavailable}
                        showNotes={showNotes}
                        showDescriptions={showDescriptions}
                        showContextBadge={showContextBadge}
                        showDependencyBadges={showDependencyBadges}
                        showSubtaskBadge={showSubtaskBadge}
                        monochromeBullets={monochromeBullets}
                        visibleColumns={visibleColumns}
                        collapsedTaskIds={collapsedTaskIds}
                        onToggleCollapseTask={onToggleCollapseTask}
                        onExpandSubtasks={onExpandSubtasks}
                        onCollapseSubtasks={onCollapseSubtasks}
                        onUpdateDescription={onUpdateDescription}
                        dndEnabled={Boolean(onMoveTask)}
                        dropIndicator={dropIndicator}
                        getAllowedNextStatuses={getAllowedNextStatuses}
                        getStatusStage={getStatusStage}
                        getTaskAvailability={getTaskAvailability}
                        getTaskDependencies={getTaskDependencies}
                        groupByMode={groupByMode}
                        getTaskContextLabel={getTaskContextLabel}
                        getTaskContextLabels={getTaskContextLabels}
                        getTaskOwnerLabel={getTaskOwnerLabel}
                        composerVisibleFields={composerVisibleFields}
                        composerFieldOptions={composerFieldOptions}
                        onChangeComposerFields={onChangeComposerFields}
                        taskTypeOptions={taskTypeOptions}
                        contextOptions={contextOptions}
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
                        getTaskActions={getTaskActions}
                        onTaskAction={onTaskAction}
                        showActionTooltips={showActionTooltips}
                        actionsColumnConfig={actionsColumnConfig}
                        statusColumnConfig={statusColumnConfig}
                        onTransitionStatus={onTransitionStatus}
                        onChangePriority={onChangePriority}
                        onUpdateSchedule={onUpdateSchedule}
                        onMoveTask={onMoveTask}
                        onConvertTaskToContext={onConvertTaskToContext}
                        externalLinkRules={externalLinkRules}
                        onSaveExternalLinkRules={onSaveExternalLinkRules}
                        resolveTaskExternalLinks={resolveTaskExternalLinks}
                        resolveCandidateExternalLink={
                          resolveCandidateExternalLink
                        }
                        onSaveTaskExternalLinks={onSaveTaskExternalLinks}
                      />
                      {onCreateTaskInGroup && showGroupHeaders && (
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
