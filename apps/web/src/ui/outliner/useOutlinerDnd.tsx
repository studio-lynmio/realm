import {
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { Tag } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { REALM_PALETTE, STATUS_LABELS } from "../theme";
import {
  computeDropSortOrder,
  type DropIndicator,
  type DropZone,
  type OutlinerTaskItem,
  type TaskPlacement,
} from "./outlinerTypes";

export interface UseOutlinerDndParams<TTask extends OutlinerTaskItem> {
  placementMap: Map<string, TaskPlacement<TTask>>;
  showGroupHeaders: boolean;
  groupByMode:
    | "status"
    | "lifecyclePhase"
    | "stage"
    | "priority"
    | "context"
    | "none";
  onAssignTaskContext?:
    | ((
        task: TTask,
        contextId: string,
        contextLabel?: string,
      ) => Promise<void> | void)
    | undefined;
  onTransitionStatus: (task: TTask, toStatus: string) => Promise<void> | void;
  onMoveTask?:
    | ((
        taskId: string,
        newParentTaskId: string | null,
        sortOrder: number,
      ) => Promise<void> | void)
    | undefined;
  isDescendant?:
    | ((ancestorId: string, descendantId: string) => boolean)
    | undefined;
}

export function useOutlinerDnd<TTask extends OutlinerTaskItem>({
  placementMap,
  showGroupHeaders,
  groupByMode,
  onAssignTaskContext,
  onTransitionStatus,
  onMoveTask,
  isDescendant,
}: UseOutlinerDndParams<TTask>) {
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

  const handleDragCancel = () => {
    clearSidebarDropTarget();
    setActiveTaskId(null);
    setDropIndicator(null);
    setOverGroupKey(null);
  };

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

  return {
    sensors,
    activeTaskId,
    activeTask,
    dropIndicator,
    overGroupKey,
    hoveredSidebarCtxLabel,
    dropHint,
    handleDragStart,
    handleDragMove,
    handleDragOver,
    handleDragEnd,
    handleDragCancel,
  };
}

export function OutlinerDragOverlay({
  activeTask,
  dropHint,
}: {
  activeTask: OutlinerTaskItem | null;
  dropHint: string | null;
}) {
  return (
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
  );
}
