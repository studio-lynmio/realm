import { Button, Dropdown, type MenuProps, Popconfirm, Tooltip } from "antd";
import { type CSSProperties, useEffect, useMemo } from "react";
import {
  FIELD_ICONS,
  IconArchive,
  IconTrash,
  PriorityFlagIcon,
} from "../icons";
import { type SchedulePatch, SchedulePopover } from "../SchedulePopover";
import { formatPriorityLabel, REALM_PALETTE } from "../theme";
import type { TaskActionDescriptor } from "./outlinerTypes";

export interface OutlinerBatchActionBarProps {
  selectedIds: readonly string[];
  onClearSelection: () => void;
  onBatchSetPriority?: (priority: number | null) => Promise<void> | void;
  onBatchSchedule?: (patch: SchedulePatch) => Promise<void> | void;
  onBatchSetContext?: (contextId: string | null) => Promise<void> | void;
  commonActions?: readonly TaskActionDescriptor[];
  onExecuteAction?: (actionKey: string) => Promise<void> | void;
  onBatchArchive?: () => Promise<void> | void;
  onBatchDelete?: () => Promise<void> | void;
  contextOptions?: ReadonlyArray<{ id: string; label: string }>;
  className?: string;
  style?: CSSProperties;
}

const PRIORITY_OPTIONS = [
  { key: "0", value: 0, color: "#ef4444" },
  { key: "1", value: 1, color: "#f97316" },
  { key: "2", value: 2, color: "#eab308" },
  { key: "3", value: 3, color: "#3b82f6" },
  { key: "none", value: null, color: "#737373" },
] as const;

export function OutlinerBatchActionBar({
  selectedIds,
  onClearSelection,
  onBatchSetPriority,
  onBatchSchedule,
  onBatchSetContext,
  commonActions = [],
  onExecuteAction,
  onBatchArchive,
  onBatchDelete,
  contextOptions = [],
  className,
  style,
}: OutlinerBatchActionBarProps) {
  // Clear selection on Escape key
  useEffect(() => {
    if (selectedIds.length === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClearSelection();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedIds.length, onClearSelection]);

  const priorityMenuItems = useMemo<NonNullable<MenuProps["items"]>>(() => {
    return PRIORITY_OPTIONS.map((p) => ({
      key: p.key,
      label: (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
          }}
        >
          <PriorityFlagIcon size={14} color={p.color} />
          <span>{formatPriorityLabel(p.value)}</span>
        </span>
      ),
    }));
  }, []);

  const contextMenuItems = useMemo<NonNullable<MenuProps["items"]>>(() => {
    const items: NonNullable<MenuProps["items"]> = [
      {
        key: "__clear__",
        label: (
          <span style={{ color: "var(--text-4, #9f9f9f)", fontSize: 13 }}>
            Clear Context
          </span>
        ),
      },
    ];

    if (contextOptions.length > 0) {
      items.push({ type: "divider" });
      for (const opt of contextOptions) {
        items.push({
          key: opt.id,
          label: <span style={{ fontSize: 13 }}>{opt.label}</span>,
        });
      }
    }

    return items;
  }, [contextOptions]);

  if (selectedIds.length === 0) {
    return null;
  }

  const divider = (
    <div
      style={{
        width: 1,
        height: 18,
        background: "rgba(255, 255, 255, 0.12)",
        flexShrink: 0,
      }}
    />
  );

  return (
    <div
      className={`realm-batch-action-bar ${className ?? ""}`}
      style={{
        position: "fixed",
        bottom: 24,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 1000,
        background: "var(--bg-elevated, #222222)",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        borderRadius: "var(--radius-lg, 8px)",
        boxShadow:
          "0 12px 36px rgba(0, 0, 0, 0.55), 0 2px 8px rgba(0, 0, 0, 0.4)",
        padding: "6px 14px",
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        backdropFilter: "blur(12px)",
        color: "var(--text-1, #f5f5f5)",
        maxWidth: "92vw",
        overflowX: "auto",
        ...style,
      }}
    >
      {/* Selection count & Clear */}
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          flexShrink: 0,
        }}
      >
        <span
          style={{
            fontWeight: 600,
            fontSize: 13,
            color: "var(--text-1, #f5f5f5)",
          }}
        >
          {selectedIds.length} selected
        </span>
        <Button
          size="small"
          type="text"
          onClick={onClearSelection}
          style={{
            fontSize: 11,
            color: "var(--text-4, #9f9f9f)",
            height: 22,
            padding: "0 6px",
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          <span>Clear</span>
          <kbd
            style={{
              fontSize: 10,
              background: "rgba(255, 255, 255, 0.08)",
              border: "1px solid rgba(255, 255, 255, 0.12)",
              borderRadius: 3,
              padding: "0 3px",
              color: "var(--text-3, #bebebe)",
            }}
          >
            Esc
          </kbd>
        </Button>
      </div>

      {divider}

      {/* Priority Picker */}
      {onBatchSetPriority && (
        <Dropdown
          menu={{
            items: priorityMenuItems,
            onClick: ({ key }) =>
              onBatchSetPriority(key === "none" ? null : Number(key)),
          }}
          trigger={["click"]}
        >
          <Button
            size="small"
            type="text"
            icon={<FIELD_ICONS.priority size={14} />}
            style={{
              color: "var(--text-2, #dddcdc)",
              fontSize: 12,
              height: 26,
            }}
          >
            Priority
          </Button>
        </Dropdown>
      )}

      {/* Schedule Popover */}
      {onBatchSchedule && (
        <SchedulePopover
          value={{
            deferUntil: null,
            plannedAt: null,
            dueAt: null,
            estimatedHours: null,
          }}
          onChange={(patch) => onBatchSchedule(patch)}
        >
          <Button
            size="small"
            type="text"
            icon={<FIELD_ICONS.dates size={14} />}
            style={{
              color: "var(--text-2, #dddcdc)",
              fontSize: 12,
              height: 26,
            }}
          >
            Schedule
          </Button>
        </SchedulePopover>
      )}

      {/* Context Picker */}
      {onBatchSetContext && (
        <Dropdown
          menu={{
            items: contextMenuItems,
            onClick: ({ key }) =>
              onBatchSetContext(key === "__clear__" ? null : key),
          }}
          trigger={["click"]}
        >
          <Button
            size="small"
            type="text"
            icon={<FIELD_ICONS.context size={14} />}
            style={{
              color: "var(--text-2, #dddcdc)",
              fontSize: 12,
              height: 26,
            }}
          >
            Context
          </Button>
        </Dropdown>
      )}

      {/* Intersected WS-HumanTask Operations */}
      {commonActions.length > 0 && (
        <>
          {divider}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              flexShrink: 0,
            }}
          >
            {commonActions.map((action) => {
              const isPrimary = action.group === "primary";
              const button = (
                <Button
                  key={action.key}
                  size="small"
                  type={isPrimary ? "primary" : "default"}
                  disabled={Boolean(action.disabled)}
                  onClick={() => onExecuteAction?.(action.key)}
                  style={{
                    fontSize: 12,
                    height: 26,
                    padding: "0 10px",
                    background: isPrimary
                      ? REALM_PALETTE.accent
                      : "rgba(255, 255, 255, 0.06)",
                    borderColor: isPrimary
                      ? "transparent"
                      : "rgba(255, 255, 255, 0.12)",
                    color: isPrimary
                      ? REALM_PALETTE.accentTextOn
                      : "var(--text-2, #dddcdc)",
                  }}
                >
                  {action.label}
                </Button>
              );

              if (action.disabled && action.disabledReason) {
                return (
                  <Tooltip key={action.key} title={action.disabledReason}>
                    <span>{button}</span>
                  </Tooltip>
                );
              }

              return button;
            })}
          </div>
        </>
      )}

      {(onBatchArchive || onBatchDelete) && divider}

      {/* Archive Button */}
      {onBatchArchive && (
        <Button
          size="small"
          type="text"
          icon={<IconArchive size={14} />}
          onClick={() => onBatchArchive()}
          style={{
            color: "var(--text-3, #bebebe)",
            fontSize: 12,
            height: 26,
          }}
        >
          Archive
        </Button>
      )}

      {/* Delete Button */}
      {onBatchDelete && (
        <Popconfirm
          title={`Delete ${selectedIds.length} tasks?`}
          description="Are you sure you want to delete the selected tasks?"
          onConfirm={() => onBatchDelete()}
          okText="Delete"
          okButtonProps={{ danger: true }}
        >
          <Button
            size="small"
            type="text"
            danger
            icon={<IconTrash size={14} />}
            style={{
              fontSize: 12,
              height: 26,
            }}
          >
            Delete
          </Button>
        </Popconfirm>
      )}
    </div>
  );
}
