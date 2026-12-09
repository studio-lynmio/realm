import {
  ArrowBendUpRight,
  ArrowUUpLeft,
  CaretDown,
  Check,
  Pause,
  Play,
  UserCheck,
  Warning,
  X,
} from "@phosphor-icons/react";
import { Popover, Tooltip } from "antd";
import { useState } from "react";
import { StatusTag } from "../StatusTag";
import { REALM_PALETTE } from "../theme";
import type { TaskActionDescriptor } from "./outlinerTypes";

const ACTION_COLOR_HEX: Record<string, string> = {
  magenta: "#ec4899",
  orange: "#f97316",
  yellow: "#eab308",
  brown: "#b45309",
  cyan: "#06b6d4",
  green: "#22c55e",
  blue: "#3b82f6",
  red: "#ef4444",
  default: "#8e8e8e",
};

function renderActionIcon(iconName?: string, colorHex?: string) {
  const size = 14;
  const style = colorHex
    ? { color: colorHex, flexShrink: 0 }
    : { flexShrink: 0 };
  switch (iconName) {
    case "Play":
      return <Play size={size} weight="bold" style={style} />;
    case "Check":
      return <Check size={size} weight="bold" style={style} />;
    case "Pause":
      return <Pause size={size} weight="bold" style={style} />;
    case "UserCheck":
      return <UserCheck size={size} weight="bold" style={style} />;
    case "ArrowBendUpRight":
    case "Forward":
      return <ArrowBendUpRight size={size} weight="bold" style={style} />;
    case "X":
      return <X size={size} weight="bold" style={style} />;
    case "Warning":
    case "AlertTriangle":
      return <Warning size={size} weight="bold" style={style} />;
    case "ArrowUUpLeft":
    case "CornerUpLeft":
      return <ArrowUUpLeft size={size} weight="bold" style={style} />;
    default:
      return null;
  }
}

function ActionMenuItem({
  act,
  loading,
  onSelect,
}: {
  act: TaskActionDescriptor;
  loading: boolean;
  onSelect: (key: string) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const isDanger = act.group === "danger" || act.group === "exception";
  const colorHex = act.color
    ? (ACTION_COLOR_HEX[act.color] ?? act.color)
    : undefined;
  const isDisabled = act.disabled || loading;

  const btn = (
    <button
      type="button"
      disabled={isDisabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!isDisabled) {
          onSelect(act.key);
        }
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        width: "100%",
        padding: "6px 8px",
        borderRadius: 5,
        background: isDisabled
          ? "transparent"
          : hovered
            ? "rgba(255, 255, 255, 0.08)"
            : "transparent",
        border: "none",
        cursor: isDisabled ? "not-allowed" : "pointer",
        textAlign: "left",
        opacity: isDisabled ? 0.45 : 1,
        transition: "background 0.15s ease",
      }}
    >
      {renderActionIcon(act.iconName, colorHex)}
      <span
        style={{
          fontSize: "var(--fs-pill)",
          color: isDanger ? "#f87171" : "var(--text-1)",
          fontWeight: 500,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {act.label}
      </span>
    </button>
  );

  if (act.disabled && act.disabledReason) {
    return (
      <Tooltip title={act.disabledReason} placement="right">
        <div style={{ width: "100%" }}>{btn}</div>
      </Tooltip>
    );
  }
  return btn;
}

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

  const handleSelect = (key: string) => {
    setOpen(false);
    onActionSelect(key);
  };

  const content = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        minWidth: 180,
        maxWidth: 240,
        padding: "2px 0",
      }}
    >
      {primaryActions.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <div
            style={{
              fontSize: "var(--fs-meta)",
              color: "var(--text-4)",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              padding: "2px 8px 4px",
            }}
          >
            Lifecycle Actions
          </div>
          {primaryActions.map((act) => (
            <ActionMenuItem
              key={act.key}
              act={act}
              loading={loading}
              onSelect={handleSelect}
            />
          ))}
        </div>
      )}

      {secondaryActions.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {primaryActions.length > 0 && (
            <div
              style={{
                height: 1,
                background: "var(--border-subtle, rgba(255,255,255,0.08))",
                margin: "4px 0",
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
              padding: "2px 8px 4px",
            }}
          >
            Operations
          </div>
          {secondaryActions.map((act) => (
            <ActionMenuItem
              key={act.key}
              act={act}
              loading={loading}
              onSelect={handleSelect}
            />
          ))}
        </div>
      )}

      {dangerActions.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {(primaryActions.length > 0 || secondaryActions.length > 0) && (
            <div
              style={{
                height: 1,
                background: "var(--border-subtle, rgba(255,255,255,0.08))",
                margin: "4px 0",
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
              padding: "2px 8px 4px",
            }}
          >
            Coordinator / Force
          </div>
          {dangerActions.map((act) => (
            <ActionMenuItem
              key={act.key}
              act={act}
              loading={loading}
              onSelect={handleSelect}
            />
          ))}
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
        padding: 6,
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
