import { CaretDown } from "@phosphor-icons/react";
import { Button, Popover, Tooltip } from "antd";
import { useState } from "react";
import { StatusTag } from "../StatusTag";
import { REALM_PALETTE } from "../theme";
import type { TaskActionDescriptor } from "./outlinerTypes";

export interface TaskStatusActionPopoverProps {
  status: string;
  isTerminal?: boolean;
  actions?: readonly TaskActionDescriptor[];
  onActionSelect: (actionKey: string) => void;
  loading?: boolean;
  disabled?: boolean;
}

export function TaskStatusActionPopover({
  status,
  isTerminal = false,
  actions = [],
  onActionSelect,
  loading = false,
  disabled = false,
}: TaskStatusActionPopoverProps) {
  const [open, setOpen] = useState(false);

  if (isTerminal || actions.length === 0 || disabled) {
    return <StatusTag status={status} />;
  }

  const isPrimary = (g: TaskActionDescriptor["group"]) =>
    g === "primary" || g === "lifecycle" || g === "review";
  const isSecondary = (g: TaskActionDescriptor["group"]) =>
    g === "secondary" || g === "coordination";
  const isDanger = (g: TaskActionDescriptor["group"]) =>
    g === "danger" || g === "exception";

  const primaryActions = actions.filter((a) => isPrimary(a.group));
  const secondaryActions = actions.filter((a) => isSecondary(a.group));
  const dangerActions = actions.filter((a) => isDanger(a.group));

  const renderActionBtn = (act: TaskActionDescriptor) => {
    const btn = (
      <Button
        key={act.key}
        size="small"
        type={isPrimary(act.group) ? "primary" : "default"}
        danger={isDanger(act.group)}
        disabled={act.disabled || loading}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(false);
          onActionSelect(act.key);
        }}
        style={{
          textAlign: "left",
          justifyContent: "flex-start",
          width: "100%",
          fontSize: "var(--fs-pill)",
          ...(act.color && !isPrimary(act.group)
            ? { color: act.color, borderColor: act.color }
            : {}),
        }}
      >
        {act.label}
      </Button>
    );

    if (act.disabled && act.disabledReason) {
      return (
        <Tooltip key={act.key} title={act.disabledReason} placement="right">
          <div style={{ width: "100%" }}>{btn}</div>
        </Tooltip>
      );
    }
    return btn;
  };

  const content = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        minWidth: 180,
        maxWidth: 240,
        padding: "4px 0",
      }}
    >
      {primaryActions.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <div
            style={{
              fontSize: "var(--fs-meta)",
              color: "var(--text-4)",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              paddingLeft: 4,
            }}
          >
            Lifecycle Actions
          </div>
          {primaryActions.map(renderActionBtn)}
        </div>
      )}

      {secondaryActions.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {primaryActions.length > 0 && (
            <div
              style={{
                height: 1,
                background: "var(--border-subtle, rgba(255,255,255,0.08))",
                margin: "2px 0",
              }}
            />
          )}
          <div
            style={{
              fontSize: "var(--fs-meta)",
              color: "var(--text-4)",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              paddingLeft: 4,
            }}
          >
            Operations
          </div>
          {secondaryActions.map(renderActionBtn)}
        </div>
      )}

      {dangerActions.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {(primaryActions.length > 0 || secondaryActions.length > 0) && (
            <div
              style={{
                height: 1,
                background: "var(--border-subtle, rgba(255,255,255,0.08))",
                margin: "2px 0",
              }}
            />
          )}
          <div
            style={{
              fontSize: "var(--fs-meta)",
              color: "var(--text-4)",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              paddingLeft: 4,
            }}
          >
            Coordinator / Force
          </div>
          {dangerActions.map(renderActionBtn)}
        </div>
      )}
    </div>
  );

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      content={content}
      trigger={["click"]}
      placement="bottomLeft"
      overlayInnerStyle={{
        backgroundColor: REALM_PALETTE.bgElevated,
        border: "1px solid rgba(255, 255, 255, 0.12)",
        borderRadius: 6,
        padding: 8,
      }}
    >
      <button
        type="button"
        className="realm-cell-trigger"
        onClick={(e) => {
          e.stopPropagation();
        }}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          cursor: "pointer",
          background: "transparent",
          border: "none",
          padding: 0,
        }}
      >
        <StatusTag status={status} />
        <CaretDown
          size={11}
          style={{
            color: "var(--text-3)",
            transition: "transform 0.15s ease",
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
          }}
        />
      </button>
    </Popover>
  );
}
