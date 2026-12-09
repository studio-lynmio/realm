import {
  ArrowCounterClockwise,
  Check,
  CheckCircle,
  CopySimple,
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
import { Dropdown, type MenuProps, Popover, Tooltip } from "antd";
import { useState } from "react";
import { StatusTag } from "../StatusTag";
import type { TaskActionDescriptor } from "./outlinerTypes";

const DEFAULT_ACTION_PILL_STYLE: { bg: string; fg: string } = {
  bg: "#3f3f46",
  fg: "#d4d4d8",
};

const ACTION_PILL_STYLES: Record<string, { bg: string; fg: string }> = {
  magenta: { bg: "#db2777", fg: "#ffffff" },
  orange: { bg: "#ea580c", fg: "#ffffff" },
  yellow: { bg: "#eab308", fg: "#1c1c1c" },
  brown: { bg: "#78350f", fg: "#fef3c7" },
  cyan: { bg: "#0891b2", fg: "#ffffff" },
  green: { bg: "#16a34a", fg: "#ffffff" },
  blue: { bg: "#2563eb", fg: "#ffffff" },
  red: { bg: "#dc2626", fg: "#ffffff" },
  default: DEFAULT_ACTION_PILL_STYLE,
};

export function renderActionIcon(iconName?: string, colorHex?: string) {
  const size = 13;
  const style = colorHex
    ? { color: colorHex, flexShrink: 0 }
    : { flexShrink: 0 };
  switch (iconName) {
    case "Lightning":
      return <Lightning size={size} weight="bold" style={style} />;
    case "UserPlus":
      return <UserPlus size={size} weight="bold" style={style} />;
    case "HandGrabbing":
      return <HandGrabbing size={size} weight="bold" style={style} />;
    case "Play":
      return <Play size={size} weight="bold" style={style} />;
    case "Stop":
      return <Stop size={size} weight="bold" style={style} />;
    case "UserMinus":
      return <UserMinus size={size} weight="bold" style={style} />;
    case "Pause":
      return <Pause size={size} weight="bold" style={style} />;
    case "PlayCircle":
      return <PlayCircle size={size} weight="bold" style={style} />;
    case "CheckCircle":
      return <CheckCircle size={size} weight="bold" style={style} />;
    case "PaperPlaneTilt":
      return <PaperPlaneTilt size={size} weight="bold" style={style} />;
    case "SealCheck":
      return <SealCheck size={size} weight="bold" style={style} />;
    case "ArrowCounterClockwise":
      return <ArrowCounterClockwise size={size} weight="bold" style={style} />;
    case "UserSwitch":
      return <UserSwitch size={size} weight="bold" style={style} />;
    case "ShareFat":
      return <ShareFat size={size} weight="bold" style={style} />;
    case "WarningCircle":
      return <WarningCircle size={size} weight="bold" style={style} />;
    case "SkipForward":
      return <SkipForward size={size} weight="bold" style={style} />;
    case "Prohibit":
      return <Prohibit size={size} weight="bold" style={style} />;
    case "WarningOctagon":
      return <WarningOctagon size={size} weight="bold" style={style} />;
    default:
      return null;
  }
}

export function buildTaskActionMenuItem(
  act: TaskActionDescriptor,
  loading: boolean,
) {
  const pillStyle =
    (act.color ? ACTION_PILL_STYLES[act.color] : undefined) ??
    DEFAULT_ACTION_PILL_STYLE;
  const targetLabel = act.targetStatusLabel ?? act.targetStatus;

  return {
    key: act.key,
    disabled: Boolean(act.disabled || loading),
    label: (
      <Tooltip
        placement="right"
        arrow={false}
        mouseEnterDelay={0.18}
        align={{ offset: [10, 0] }}
        styles={{
          root: { maxWidth: 300, paddingInline: 10 },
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
            {(act.targetStatus || targetLabel) && (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  marginBottom: 2,
                }}
              >
                <span style={{ fontSize: 11, color: "var(--text-4)" }}>→</span>
                {act.targetStatus ? (
                  <StatusTag status={act.targetStatus} />
                ) : (
                  <span
                    style={{
                      fontSize: 11,
                      color: "var(--text-3)",
                      fontWeight: 500,
                    }}
                  >
                    {targetLabel}
                  </span>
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
        <span style={{ display: "flex", alignItems: "center", width: "100%" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "2px 8px",
              borderRadius: "var(--radius-badge, 4px)",
              backgroundColor: pillStyle.bg,
              color: pillStyle.fg,
              fontSize: "var(--fs-pill)",
              fontWeight: 500,
              lineHeight: "20px",
              whiteSpace: "nowrap",
            }}
          >
            {renderActionIcon(act.iconName, pillStyle.fg)}
            <span>{act.label}</span>
          </span>
        </span>
      </Tooltip>
    ),
  };
}

function FaultPopoverContent({
  status,
  faultName,
  faultData,
}: {
  status: string;
  faultName?: string | null | undefined;
  faultData?: Record<string, unknown> | null | undefined;
}) {
  const [copied, setCopied] = useState(false);

  const title =
    faultName ?? (status === "error" ? "Protocol Error" : "Task Failed");

  const detailText =
    typeof faultData?.reason === "string"
      ? faultData.reason
      : typeof faultData?.message === "string"
        ? faultData.message
        : null;

  const jsonText =
    !detailText && faultData && Object.keys(faultData).length > 0
      ? JSON.stringify(faultData, null, 2)
      : null;

  const copySummary = () => {
    const textToCopy = detailText
      ? `${title}: ${detailText}`
      : jsonText
        ? `${title}\n${jsonText}`
        : title;
    void navigator.clipboard?.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        maxWidth: 316,
        color: "var(--text-1)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: "#f87171",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          {title}
        </span>
        <button
          type="button"
          onClick={copySummary}
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            padding: "2px 6px",
            fontSize: 11,
            color: copied ? "var(--text-accent, #38bdf8)" : "var(--text-4)",
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            borderRadius: 4,
          }}
          title="Copy fault summary"
        >
          {copied ? (
            <>
              <Check size={12} weight="bold" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <CopySimple size={12} weight="regular" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      {detailText ? (
        <div
          style={{
            fontSize: "var(--fs-meta)",
            lineHeight: 1.45,
            color: "var(--text-2)",
            wordBreak: "break-word",
          }}
        >
          {detailText}
        </div>
      ) : jsonText ? (
        <pre
          style={{
            margin: 0,
            padding: "6px 8px",
            backgroundColor: "rgba(0, 0, 0, 0.35)",
            borderRadius: 4,
            fontSize: 11,
            fontFamily: "var(--font-mono, monospace)",
            whiteSpace: "pre-wrap",
            wordBreak: "break-all",
            maxHeight: 200,
            overflowY: "auto",
            color: "var(--text-2)",
          }}
        >
          {jsonText}
        </pre>
      ) : (
        <div
          style={{
            fontSize: "var(--fs-meta)",
            color: "var(--text-4)",
            fontStyle: "italic",
          }}
        >
          No fault details recorded.
        </div>
      )}
    </div>
  );
}

export interface TaskStatusActionPopoverProps {
  status: string;
  isTerminal?: boolean;
  actions?: readonly TaskActionDescriptor[];
  onActionSelect: (actionKey: string) => void;
  loading?: boolean;
  disabled?: boolean;
  hideProtocolError?: boolean;
  allowedScopes?: readonly ("status" | "owner" | "protocol")[];
  faultName?: string | null | undefined;
  faultData?: Record<string, unknown> | null | undefined;
}

const DEFAULT_ALLOWED_SCOPES: readonly ("status" | "owner" | "protocol")[] = [
  "status",
];

const FORWARD_OPS = new Set([
  "activate",
  "start",
  "complete",
  "complete_and_request_review",
  "complete_review",
  "complete_review_approve",
  "complete_review_reject",
  "resume",
]);

const PAUSE_OPS = new Set(["stop", "suspend"]);

const EXCEPTION_OPS = new Set([
  "fail",
  "skip",
  "protocol_exit",
  "protocol_error",
]);

export function TaskStatusActionPopover({
  status,
  isTerminal = false,
  actions = [],
  onActionSelect,
  loading = false,
  disabled = false,
  hideProtocolError = false,
  allowedScopes = DEFAULT_ALLOWED_SCOPES,
  faultName,
  faultData,
}: TaskStatusActionPopoverProps) {
  if (status === "failed" || status === "error") {
    return (
      <Popover
        trigger={["click"]}
        placement="bottomLeft"
        arrow={false}
        styles={{
          root: { maxWidth: 340 },
          container: {
            backgroundColor: "#181818",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            borderRadius: 6,
            padding: "10px 12px",
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.65)",
          },
        }}
        content={
          <FaultPopoverContent
            status={status}
            faultName={faultName}
            faultData={faultData}
          />
        }
      >
        <button
          type="button"
          aria-label={
            status === "error" ? "Protocol error fault" : "Task failed fault"
          }
          className="realm-cell-trigger"
          onClick={(e) => e.stopPropagation()}
        >
          <StatusTag status={status} />
        </button>
      </Popover>
    );
  }

  const scopedActions = actions.filter((a) => {
    const scope = a.actionScope ?? "status";
    return allowedScopes.includes(scope);
  });

  const filteredActions = hideProtocolError
    ? scopedActions.filter((a) => a.operation !== "protocol_error")
    : scopedActions;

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

  const section1 = filteredActions.filter((a) => FORWARD_OPS.has(a.operation));
  const section2 = filteredActions.filter((a) => PAUSE_OPS.has(a.operation));
  const section3 = filteredActions.filter(
    (a) =>
      EXCEPTION_OPS.has(a.operation) ||
      (!FORWARD_OPS.has(a.operation) && !PAUSE_OPS.has(a.operation)),
  );

  const sections = [section1, section2, section3].filter(
    (sec) => sec.length > 0,
  );
  const menuItems: MenuProps["items"] = [];
  sections.forEach((sec, idx) => {
    if (idx > 0) {
      menuItems.push({ type: "divider" });
    }
    menuItems.push(...sec.map((a) => buildTaskActionMenuItem(a, loading)));
  });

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
