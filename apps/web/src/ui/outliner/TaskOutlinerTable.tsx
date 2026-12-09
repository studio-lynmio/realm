import {
  DndContext,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { Plus } from "@phosphor-icons/react";
import { Tag } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  InlineTaskComposer,
  type InlineTaskDraft,
} from "../InlineTaskComposer";
import { formatScheduleSummary } from "../SchedulePopover";
import { REALM_PALETTE, STATUS_LABELS } from "../theme";
import { OutlinerGroupHeader } from "./OutlinerGroupHeader";
import { OutlinerGroupTable } from "./OutlinerGroupTable";
import {
  buildPlacementMap,
  computeDropSortOrder,
  computeOutlinerColumnWidths,
  type DropIndicator,
  type DropZone,
  getOutlinerGlyphOffset,
  OUTLINER_GUTTER_WIDTH,
  type OutlinerGroup,
  type OutlinerTaskItem,
  type OutlinerTreeNode,
  type TaskOutlinerTableProps,
  type TaskPlacement,
} from "./outlinerTypes";

export type {
  OutlinerGroup,
  OutlinerTaskItem,
  OutlinerTreeNode,
  TaskOutlinerTableProps,
};

export function TaskOutlinerTable<TTask extends OutlinerTaskItem>({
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
  composerVisibleFields = ["dates", "priority"],
  composerFieldOptions = [
    { key: "dates", label: "Dates" },
    { key: "priority", label: "Priority" },
    { key: "context", label: "Context" },
    { key: "taskType", label: "Task Type" },
    { key: "taskKind", label: "Task Kind" },
  ],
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
}: TaskOutlinerTableProps<TTask>) {
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const [addingGroupKey, setAddingGroupKey] = useState<string | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(
    null,
  );
  const [overGroupKey, setOverGroupKey] = useState<string | null>(null);
  const [hoveredSidebarCtxLabel, setHoveredSidebarCtxLabel] = useState<
    string | null
  >(null);
  const pointerXRef = useRef<number>(0);
  const pointerYRef = useRef<number>(0);
  const hoveredSidebarCtxRef = useRef<{
    id: string;
    label: string;
    el: HTMLElement;
  } | null>(null);

  const onAssignTaskContextRef = useRef(onAssignTaskContext);
  onAssignTaskContextRef.current = onAssignTaskContext;

  const clearSidebarDropTarget = useCallback(() => {
    if (hoveredSidebarCtxRef.current) {
      hoveredSidebarCtxRef.current.el.removeAttribute("data-task-drop-hover");
      hoveredSidebarCtxRef.current = null;
    }
    setHoveredSidebarCtxLabel(null);
  }, []);

  const updateSidebarDropTarget = useCallback(
    (x: number, y: number) => {
      if (!onAssignTaskContextRef.current) {
        return false;
      }
      const elements = document.elementsFromPoint(x, y);
      let matchedEl: HTMLElement | null = null;
      for (const el of elements) {
        const candidate = el.closest("[data-sidebar-context-id]");
        if (candidate instanceof HTMLElement) {
          matchedEl = candidate;
          break;
        }
      }
      if (!matchedEl) {
        clearSidebarDropTarget();
        return false;
      }
      const id = matchedEl.getAttribute("data-sidebar-context-id");
      const label = matchedEl.getAttribute("data-sidebar-context-label") ?? "";
      if (!id) {
        clearSidebarDropTarget();
        return false;
      }
      if (hoveredSidebarCtxRef.current?.el !== matchedEl) {
        hoveredSidebarCtxRef.current?.el.removeAttribute(
          "data-task-drop-hover",
        );
        matchedEl.setAttribute("data-task-drop-hover", "true");
        hoveredSidebarCtxRef.current = { id, label, el: matchedEl };
      }
      setHoveredSidebarCtxLabel(label || null);
      setDropIndicator(null);
      setOverGroupKey(null);
      return true;
    },
    [clearSidebarDropTarget],
  );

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
      pointerXRef.current = e.clientX;
      pointerYRef.current = e.clientY;
      updateSidebarDropTarget(e.clientX, e.clientY);
    };
    window.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });

    return () => {
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener("pointermove", handlePointerMove);
    };
  }, [activeTaskId, updateSidebarDropTarget]);

  const placementMap = useMemo(() => {
    const map = new Map<string, TaskPlacement<TTask>>();
    for (const group of groups) {
      buildPlacementMap(group.nodes, rootTaskId, map);
    }
    return map;
  }, [groups, rootTaskId]);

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
      }),
    [groups, compact, resolveTaskExternalLinks],
  );

  const isColVisible = (colId: string) => {
    if (!visibleColumns) return true;
    return visibleColumns.includes(colId);
  };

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
    if (targetId === draggedId || isDescendant?.(draggedId, targetId)) {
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
      "clientX" in event.activatorEvent &&
      typeof event.activatorEvent.clientX === "number"
    ) {
      pointerXRef.current = event.activatorEvent.clientX + event.delta.x;
    }
    if (
      "clientY" in event.activatorEvent &&
      typeof event.activatorEvent.clientY === "number"
    ) {
      pointerYRef.current = event.activatorEvent.clientY + event.delta.y;
    }
    if (updateSidebarDropTarget(pointerXRef.current, pointerYRef.current)) {
      return;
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
      "clientX" in event.activatorEvent &&
      typeof event.activatorEvent.clientX === "number"
    ) {
      pointerXRef.current = event.activatorEvent.clientX + event.delta.x;
    }
    if (
      "clientY" in event.activatorEvent &&
      typeof event.activatorEvent.clientY === "number"
    ) {
      pointerYRef.current = event.activatorEvent.clientY + event.delta.y;
    }
    if (updateSidebarDropTarget(pointerXRef.current, pointerYRef.current)) {
      return;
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
    const sidebarTarget = hoveredSidebarCtxRef.current;

    clearSidebarDropTarget();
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

    if (sidebarTarget && onAssignTaskContext) {
      void onAssignTaskContext(
        draggedPlacement.task,
        sidebarTarget.id,
        sidebarTarget.label,
      );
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
    if (targetTaskId === draggedId || isDescendant?.(draggedId, targetTaskId)) {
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

  const dropHint = hoveredSidebarCtxLabel
    ? `→ ${hoveredSidebarCtxLabel}`
    : overGroupKey
      ? `→ ${STATUS_LABELS[overGroupKey] ?? overGroupKey}`
      : dropIndicator?.zone === "before"
        ? "↑ Above"
        : dropIndicator?.zone === "after"
          ? "↓ Below"
          : dropIndicator?.zone === "inside"
            ? "↳ Make subtask"
            : null;

  const hasGutter = Boolean(onMoveTask || onToggleSelectTask);
  const insetGutter = hasGutter && !alignGlyphToCss;
  const gutterOffset = insetGutter ? OUTLINER_GUTTER_WIDTH : 0;
  const glyphOffset = getOutlinerGlyphOffset(compact, hasGutter);
  const alignWrapperStyle = alignGlyphToCss
    ? {
        marginLeft: `calc(${alignGlyphToCss} - ${glyphOffset}px)`,
        width: `calc(100% - (${alignGlyphToCss} - ${glyphOffset}px))`,
      }
    : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        clearSidebarDropTarget();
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
          ...alignWrapperStyle,
        }}
      >
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 5,
            backgroundColor: compact ? "#111111" : "#0c0c0c",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
          }}
        >
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              tableLayout: "fixed",
            }}
          >
            <colgroup>
              <col />
              {isColVisible("owner") && (
                <col style={{ width: colWidths.owner }} />
              )}
              {isColVisible("status") && (
                <col style={{ width: colWidths.status }} />
              )}
              {isColVisible("priority") && (
                <col style={{ width: colWidths.priority }} />
              )}
              {isColVisible("dates") && (
                <col style={{ width: colWidths.dates }} />
              )}
              {!compact && isColVisible("source") && (
                <col style={{ width: colWidths.source }} />
              )}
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
                <th
                  style={{
                    padding: compact ? "4px 4px" : "5px 8px",
                    paddingLeft: gutterOffset + glyphOffset,
                    fontWeight: 500,
                  }}
                >
                  Task
                </th>
                {isColVisible("owner") && (
                  <th
                    style={{
                      padding: compact ? "4px 8px" : "5px 8px",
                      fontWeight: 500,
                    }}
                  >
                    Owner
                  </th>
                )}
                {isColVisible("status") && (
                  <th
                    style={{
                      padding: compact ? "4px 8px" : "5px 8px",
                      fontWeight: 500,
                    }}
                  >
                    Status
                  </th>
                )}
                {isColVisible("priority") && (
                  <th
                    style={{
                      padding: compact ? "4px 8px" : "5px 8px",
                      fontWeight: 500,
                    }}
                  >
                    Priority
                  </th>
                )}
                {isColVisible("dates") && (
                  <th
                    style={{
                      padding: compact ? "4px 8px" : "5px 8px",
                      fontWeight: 500,
                    }}
                  >
                    Dates
                  </th>
                )}
                {!compact && isColVisible("source") && (
                  <th
                    style={{
                      padding: "5px 8px",
                      fontWeight: 500,
                    }}
                  >
                    Source
                  </th>
                )}
              </tr>
            </thead>
          </table>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: compact ? 12 : 20,
            marginTop: compact ? 6 : 10,
          }}
        >
          {groups.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.key]);
            const submitGroupTask = async (draft: InlineTaskDraft) => {
              if (!onCreateTaskInGroup) {
                setAddingGroupKey(null);
                return;
              }
              await onCreateTaskInGroup(group.key, draft.title, draft);
              setAddingGroupKey(null);
            };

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
                      <div
                        style={{
                          padding: "6px 10px",
                          paddingLeft: gutterOffset + glyphOffset,
                          borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
                        }}
                      >
                        {addingGroupKey === group.key ? (
                          <InlineTaskComposer
                            defaultStatus={
                              groupByMode === "status" ? group.key : "ready"
                            }
                            defaultPriority={
                              groupByMode === "priority" ? group.key : "none"
                            }
                            defaultContextId={
                              groupByMode === "context" &&
                              group.key !== "__no_context__"
                                ? group.key
                                : (defaultContextId ?? null)
                            }
                            contextOptions={contextOptions}
                            visibleFields={composerVisibleFields}
                            fieldOptions={composerFieldOptions}
                            onChangeVisibleFields={onChangeComposerFields}
                            {...(taskTypeOptions ? { taskTypeOptions } : {})}
                            placeholder="Task name... (Enter to save, Esc to cancel)"
                            onSubmit={submitGroupTask}
                            onCancel={() => setAddingGroupKey(null)}
                          />
                        ) : (
                          <button
                            type="button"
                            className="realm-add-task-btn"
                            onClick={() => setAddingGroupKey(group.key)}
                          >
                            <Plus size={12} weight="bold" />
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
              fontSize: "var(--fs-pill)",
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
                  fontSize: "var(--fs-meta)",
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
