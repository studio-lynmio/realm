import { useDroppable } from "@dnd-kit/core";
import { CaretRight, Plus } from "@phosphor-icons/react";
import { Tag, Tooltip, Typography } from "antd";
import { useState } from "react";
import { KIND_ICONS } from "../icons";
import { PriorityTag, StatusTag } from "../StatusTag";
import { REALM_PALETTE, STATUS_COLOR_MAP, STATUS_LABELS } from "../theme";
import {
  OUTLINER_CARET_WIDTH,
  type OutlinerGroup,
  type OutlinerTaskItem,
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
}: {
  group: OutlinerGroup<TTask>;
  groupByMode: "status" | "stage" | "priority" | "context" | "none";
  isCollapsed: boolean;
  droppableEnabled: boolean;
  isOver: boolean;
  onToggleCollapse: () => void;
  onStartAddTask?: () => void;
  leftInset?: number;
}) {
  const [hovered, setHovered] = useState(false);
  const { setNodeRef } = useDroppable({
    id: `group:${group.key}`,
    disabled: !droppableEnabled,
  });

  const pillColor = STATUS_COLOR_MAP[group.key] ?? "default";
  const groupLabel = STATUS_LABELS[group.key] ?? group.label;

  return (
    <section
      ref={setNodeRef}
      aria-label={groupLabel}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-start",
        gap: 8,
        padding: `6px 4px 6px ${leftInset}px`,
        borderRadius: 6,
        backgroundColor: isOver ? REALM_PALETTE.accentSubtle : "transparent",
        boxShadow: isOver
          ? `inset 0 0 0 2px ${REALM_PALETTE.accent}`
          : undefined,
      }}
    >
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
          <PriorityTag priority={group.key} showEmptyLabel />
        ) : groupByMode === "context" ? (
          <Tag
            icon={<KIND_ICONS.context size={12} />}
            style={{
              margin: 0,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            {group.label}
          </Tag>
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
