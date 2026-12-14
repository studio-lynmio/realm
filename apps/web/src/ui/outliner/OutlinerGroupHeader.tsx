import { useDroppable } from "@dnd-kit/core";
import { CaretRight, Plus } from "@phosphor-icons/react";
import { Tag, Tooltip, Typography } from "antd";
import { useMemo, useState } from "react";
import { FIELD_ICONS } from "../icons";
import { ContextTag, PriorityTag, StatusTag } from "../StatusTag";
import { REALM_PALETTE, STATUS_COLOR_MAP, STATUS_LABELS } from "../theme";
import {
  OUTLINER_CARET_WIDTH,
  OUTLINER_GUTTER_WIDTH,
  type OutlinerGroup,
  type OutlinerTaskItem,
  type OutlinerTreeNode,
} from "./outlinerTypes";

export function OutlinerGroupHeader<TTask extends OutlinerTaskItem>({
  group,
  groupByMode,
  isCollapsed,
  droppableEnabled,
  isOver,
  onToggleCollapse,
  onStartAddTask,
  leftInset = 0,
  insetGutter = false,
  isGroupFullySelected = false,
  isGroupPartiallySelected = false,
  onToggleGroupSelection,
}: {
  group: OutlinerGroup<TTask>;
  groupByMode:
    | "status"
    | "lifecyclePhase"
    | "stage"
    | "priority"
    | "context"
    | "none";
  isCollapsed: boolean;
  droppableEnabled: boolean;
  isOver: boolean;
  onToggleCollapse: () => void;
  onStartAddTask?: () => void;
  leftInset?: number;
  insetGutter?: boolean;
  isGroupFullySelected?: boolean;
  isGroupPartiallySelected?: boolean;
  onToggleGroupSelection?: (select?: boolean) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const { setNodeRef } = useDroppable({
    id: `group:${group.key}`,
    disabled: !droppableEnabled,
  });

  const pillColor = STATUS_COLOR_MAP[group.key] ?? "default";
  const groupLabel = STATUS_LABELS[group.key] ?? group.label;

  const totalHours = useMemo(() => {
    function sum(nodes: readonly OutlinerTreeNode<TTask>[]): number {
      let tot = 0;
      for (const node of nodes) {
        if (
          typeof node.task.estimatedHours === "number" &&
          !Number.isNaN(node.task.estimatedHours)
        ) {
          tot += node.task.estimatedHours;
        }
        if (node.subRows && node.subRows.length > 0) {
          tot += sum(node.subRows);
        }
      }
      return tot;
    }
    return sum(group.nodes);
  }, [group.nodes]);

  const hasSelection = Boolean(onToggleGroupSelection);
  const actualLeftPadding = hasSelection && insetGutter ? 0 : leftInset;

  return (
    <section
      ref={setNodeRef}
      aria-label={groupLabel}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        position: "relative",
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-start",
        gap: 8,
        padding: `6px 4px 6px ${actualLeftPadding}px`,
        borderRadius: 6,
        backgroundColor: isOver ? REALM_PALETTE.accentSubtle : "transparent",
        boxShadow: isOver
          ? `inset 0 0 0 2px ${REALM_PALETTE.accent}`
          : undefined,
      }}
    >
      {hasSelection && (
        <div
          style={
            insetGutter
              ? {
                  width: OUTLINER_GUTTER_WIDTH,
                  height: 22,
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  paddingRight: 4,
                }
              : {
                  position: "absolute",
                  left: -OUTLINER_GUTTER_WIDTH,
                  top: 0,
                  bottom: 0,
                  width: OUTLINER_GUTTER_WIDTH,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  paddingRight: 4,
                }
          }
        >
          <input
            type="checkbox"
            ref={(el) => {
              if (el) {
                el.indeterminate = Boolean(
                  isGroupPartiallySelected && !isGroupFullySelected,
                );
              }
            }}
            checked={Boolean(isGroupFullySelected)}
            aria-label={`Select all in ${groupLabel}`}
            className={
              isGroupFullySelected || isGroupPartiallySelected || hovered
                ? "realm-row-checkbox realm-row-checkbox--visible"
                : "realm-row-checkbox"
            }
            onChange={() => onToggleGroupSelection?.(!isGroupFullySelected)}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
      <button
        type="button"
        onClick={onToggleCollapse}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          border: "none",
          background: "transparent",
          padding: 0,
          color: REALM_PALETTE.textPrimary,
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <span
          style={{
            width: OUTLINER_CARET_WIDTH,
            height: 22,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--text-3)",
          }}
        >
          <CaretRight
            size={13}
            weight="fill"
            style={{
              transform: isCollapsed ? "rotate(0deg)" : "rotate(90deg)",
              transition: "transform 0.15s ease",
            }}
          />
        </span>
        {groupByMode === "status" ? (
          <StatusTag status={group.key} />
        ) : groupByMode === "priority" ? (
          <PriorityTag
            priority={
              group.key === "none" || group.key === "__no_priority__"
                ? null
                : Number(group.key)
            }
            showEmptyLabel
          />
        ) : groupByMode === "context" ? (
          <ContextTag
            label={group.label}
            muted={group.key === "__no_context__"}
          />
        ) : (
          <Tag color={pillColor} style={{ margin: 0 }}>
            {groupLabel}
          </Tag>
        )}
        <Typography.Text
          style={{
            fontSize: "var(--fs-meta)",
            color: "var(--text-3)",
          }}
        >
          {group.nodes.length}
        </Typography.Text>
        {totalHours > 0 && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 3,
              fontSize: "var(--fs-meta)",
              color: "var(--text-4)",
              marginLeft: 2,
            }}
            title={`Total estimate: ${totalHours}h`}
          >
            <FIELD_ICONS.estimate size={11} />
            <span>
              {Number.isInteger(totalHours)
                ? `${totalHours}h`
                : `${totalHours.toFixed(1)}h`}
            </span>
          </span>
        )}
      </button>
      {onStartAddTask && (
        <Tooltip title="Add Task">
          <button
            type="button"
            aria-label={`Add task to ${group.key}`}
            onClick={(e) => {
              e.stopPropagation();
              onStartAddTask();
            }}
            style={{
              width: 22,
              height: 22,
              borderRadius: 4,
              border: "none",
              background: "transparent",
              color: REALM_PALETTE.textSecondary,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              opacity: hovered ? 1 : 0,
              transition: "opacity 0.12s ease",
              padding: 0,
            }}
          >
            <Plus size={13} weight="bold" />
          </button>
        </Tooltip>
      )}
    </section>
  );
}
