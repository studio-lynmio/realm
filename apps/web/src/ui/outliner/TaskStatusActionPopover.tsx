import {
  ArrowCounterClockwise,
  CheckCircle,
  HandGrabbing,
  Lightning,
  PaperPlaneTilt,
  Pause,
  Play,
  PlayCircle,
  Prohibit,
  SealCheck,
  ShareFat,
  SkipForward,
  Stop,
  UserMinus,
  UserPlus,
  UserSwitch,
  WarningCircle,
  WarningOctagon,
} from "@phosphor-icons/react";
import { Dropdown, type MenuProps, Tooltip } from "antd";
import { StatusTag } from "../StatusTag";
import type { TaskActionDescriptor } from "./outlinerTypes";

const ACTION_COLOR_HEX: Record<string, string> = {
  magenta: "#ec4899",
  orange: "#f97316",
  yellow: "#eab308",
  brown: "#a16207",
  cyan: "#06b6d4",
  green: "#22c55e",
  blue: "#3b82f6",
  red: "#ef4444",
  default: "#8e8e8e",
};

function renderActionIcon(iconName?: string, colorHex?: string) {
  const size = 15;
  const style = colorHex
    ? { color: colorHex, flexShrink: 0 }
    : { flexShrink: 0 };
  switch (iconName) {
    case "Lightning":
      return <Lightning size={size} weight="regular" style={style} />;
    case "UserPlus":
      return <UserPlus size={size} weight="regular" style={style} />;
    case "HandGrabbing":
      return <HandGrabbing size={size} weight="regular" style={style} />;
    case "Play":
      return <Play size={size} weight="regular" style={style} />;
    case "Stop":
      return <Stop size={size} weight="regular" style={style} />;
    case "UserMinus":
      return <UserMinus size={size} weight="regular" style={style} />;
    case "Pause":
      return <Pause size={size} weight="regular" style={style} />;
    case "PlayCircle":
      return <PlayCircle size={size} weight="regular" style={style} />;
    case "CheckCircle":
      return <CheckCircle size={size} weight="regular" style={style} />;
    case "PaperPlaneTilt":
      return <PaperPlaneTilt size={size} weight="regular" style={style} />;
    case "SealCheck":
      return <SealCheck size={size} weight="regular" style={style} />;
    case "ArrowCounterClockwise":
      return (
        <ArrowCounterClockwise size={size} weight="regular" style={style} />
      );
    case "UserSwitch":
      return <UserSwitch size={size} weight="regular" style={style} />;
    case "ShareFat":
      return <ShareFat size={size} weight="regular" style={style} />;
    case "WarningCircle":
      return <WarningCircle size={size} weight="regular" style={style} />;
    case "SkipForward":
      return <SkipForward size={size} weight="regular" style={style} />;
    case "Prohibit":
      return <Prohibit size={size} weight="regular" style={style} />;
    case "WarningOctagon":
      return <WarningOctagon size={size} weight="regular" style={style} />;
    default:
      return null;
  }
}

function buildMenuItem(act: TaskActionDescriptor, loading: boolean) {
  const colorHex = act.color
    ? (ACTION_COLOR_HEX[act.color] ?? act.color)
    : undefined;
  const isDanger =
    act.operation === "fail" ||
    act.operation === "protocol_exit" ||
    act.operation === "protocol_error" ||
    act.key === "complete_review_reject";

  return {
    key: act.key,
    danger: isDanger,
    disabled: Boolean(act.disabled || loading),
    label: (
      <Tooltip
        placement="right"
        arrow={false}
        mouseEnterDelay={0.2}
        styles={{
          root: { maxWidth: 320 },
          container: {
            backgroundColor: "#181818",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            borderRadius: 6,
            padding: "8px 10px",
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
          },
        }}
        title={
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {act.specSection && (
              <div
                style={{
                  fontSize: 11,
                  color: "var(--text-4)",
                  fontWeight: 500,
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <span>{act.specSection}</span>
                {act.targetStatusLabel && (
                  <span>→ {act.targetStatusLabel}</span>
                )}
              </div>
            )}
            {act.specDescription && (
              <div
                style={{
                  fontSize: "var(--fs-meta)",
                  lineHeight: 1.45,
                  color: "var(--text-2)",
                  fontWeight: 400,
                }}
              >
                {act.specDescription}
              </div>
            )}
            {act.disabled && act.disabledReason && (
              <div
                style={{
                  fontSize: 11,
                  color: "#f87171",
                  marginTop: 2,
                }}
              >
                {act.disabledReason}
              </div>
            )}
          </div>
        }
      >
        <span
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            width: "100%",
            minWidth: 196,
          }}
        >
          <span
            style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
          >
            {renderActionIcon(act.iconName, colorHex)}
            <span>{act.label}</span>
          </span>
          {act.targetStatusLabel && (
            <span
              style={{
                fontSize: 11,
                color: "var(--text-5)",
                fontWeight: 400,
                whiteSpace: "nowrap",
              }}
            >
              → {act.targetStatusLabel}
            </span>
          )}
        </span>
      </Tooltip>
    ),
  };
}

export interface TaskStatusActionPopoverProps {
  status: string;
  isTerminal?: boolean;
  actions?: readonly TaskActionDescriptor[];
  onActionSelect: (actionKey: string) => void;
  loading?: boolean;
  disabled?: boolean;
  hideProtocolError?: boolean;
}

export function TaskStatusActionPopover({
  status,
  isTerminal = false,
  actions = [],
  onActionSelect,
  loading = false,
  disabled = false,
  hideProtocolError = false,
}: TaskStatusActionPopoverProps) {
  const filteredActions = hideProtocolError
    ? actions.filter((a) => a.operation !== "protocol_error")
    : actions;

  if (isTerminal || filteredActions.length === 0 || disabled) {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          padding: "4px 8px",
          minHeight: 32,
        }}
      >
        <StatusTag status={status} />
      </span>
    );
  }

  const isProtocol = (act: TaskActionDescriptor) =>
    act.operation === "protocol_exit" || act.operation === "protocol_error";

  const isLifecycleOrReview = (act: TaskActionDescriptor) =>
    !isProtocol(act) &&
    (act.group === "lifecycle" ||
      act.group === "review" ||
      act.group === "primary");

  const isOtherParticipant = (act: TaskActionDescriptor) =>
    !isProtocol(act) && !isLifecycleOrReview(act);

  const lifecycleActions = filteredActions.filter(isLifecycleOrReview);
  const otherParticipantActions = filteredActions.filter(isOtherParticipant);
  const protocolActions = filteredActions.filter(isProtocol);

  const participantChildren: MenuProps["items"] = [
    ...lifecycleActions.map((a) => buildMenuItem(a, loading)),
    ...(lifecycleActions.length > 0 && otherParticipantActions.length > 0
      ? [{ type: "divider" as const }]
      : []),
    ...otherParticipantActions.map((a) => buildMenuItem(a, loading)),
  ];

  const menuItems: MenuProps["items"] = [];

  if (participantChildren.length > 0) {
    menuItems.push({
      type: "group",
      key: "participant-operations",
      label: "Participant Operations",
      children: participantChildren,
    });
  }

  if (protocolActions.length > 0) {
    menuItems.push({
      type: "group",
      key: "coordination-protocol",
      label: "Coordination Protocol",
      children: protocolActions.map((a) => buildMenuItem(a, loading)),
    });
  }

  const handleMenuClick: MenuProps["onClick"] = ({ key, domEvent }) => {
    domEvent.stopPropagation();
    onActionSelect(key);
  };

  return (
    <Dropdown
      trigger={["click"]}
      placement="bottomLeft"
      disabled={loading || disabled}
      menu={{
        items: menuItems,
        onClick: handleMenuClick,
      }}
    >
      <button
        type="button"
        aria-label="Task status actions"
        className="realm-cell-trigger"
        onClick={(e) => e.stopPropagation()}
      >
        <StatusTag status={status} />
      </button>
    </Dropdown>
  );
}
