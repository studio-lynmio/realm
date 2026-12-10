import { CaretDown } from "@phosphor-icons/react";
import { Button, Popover, Space, Tooltip } from "antd";
import { useState } from "react";
import {
  ACTION_COLOR_MAP,
  DEFAULT_ACTION_PILL_STYLE,
  renderActionIcon,
  renderActionTooltipContent,
  TOOLTIP_STYLES,
} from "./actionPalette";
import type { TaskActionDescriptor } from "./outlinerTypes";
import { buildActionRows, FaultPopoverContent } from "./StatusTriggerPopover";

export interface ActionSplitButtonProps {
  status: string;
  isTerminal?: boolean | undefined;
  actions?: readonly TaskActionDescriptor[] | undefined;
  onActionSelect: (actionKey: string) => void;
  loading?: boolean | undefined;
  disabled?: boolean | undefined;
  hideProtocolError?: boolean | undefined;
  allowedScopes?: readonly ("status" | "owner" | "protocol")[] | undefined;
  faultName?: string | null | undefined;
  faultData?: Record<string, unknown> | null | undefined;
  showActionTooltips?: boolean | undefined;
  displayStyle?: "split" | "menu" | undefined;
  compact?: boolean | undefined;
}

const DEFAULT_ALLOWED_SCOPES: readonly ("status" | "owner" | "protocol")[] = [
  "status",
];

export function ActionSplitButton({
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
  showActionTooltips = true,
  displayStyle = "split",
  compact = false,
}: ActionSplitButtonProps) {
  const [open, setOpen] = useState(false);

  const handleSelectAction = (key: string) => {
    setOpen(false);
    onActionSelect(key);
  };

  const containerHeight = compact ? 36 : 42;

  if (status === "failed" || status === "error") {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          height: containerHeight,
          minHeight: containerHeight,
          padding: compact ? "0 6px" : "0 8px",
        }}
      >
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
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              height: 24,
              padding: "0 8px",
              borderRadius: 4,
              border: "1px solid rgba(255, 255, 255, 0.12)",
              background: "transparent",
              color: "var(--text-3)",
              fontSize: "var(--fs-pill)",
              fontWeight: 500,
              cursor: "pointer",
              transition: "background 0.15s ease, color 0.15s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "rgba(255, 255, 255, 0.05)";
              e.currentTarget.style.color = "var(--text-2)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = "var(--text-3)";
            }}
          >
            <span>Fault</span>
          </button>
        </Popover>
      </div>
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
    return null;
  }

  const getPrimaryForwardCandidates = (s: string): readonly string[] => {
    if (s === "created") return ["activate"];
    if (s === "ready") return ["claim", "start"];
    if (s === "reserved") return ["start"];
    if (s === "in_progress") return ["complete", "complete_review_approve"];
    if (s.startsWith("suspended_")) return ["resume"];
    return [];
  };

  const primaryCandidates = getPrimaryForwardCandidates(status);
  const primaryForwardAct = primaryCandidates.reduce<
    TaskActionDescriptor | undefined
  >((found, candidate) => {
    if (found) return found;
    return filteredActions.find(
      (a) => (a.key === candidate || a.operation === candidate) && !a.disabled,
    );
  }, undefined);

  const popoverContent = buildActionRows({
    filteredActions,
    loading,
    showActionTooltips,
    allowedScopes,
    onActionSelect: handleSelectAction,
    sectioned: true,
  });

  if (primaryForwardAct && displayStyle === "split") {
    const colorToken =
      (primaryForwardAct.color
        ? ACTION_COLOR_MAP[primaryForwardAct.color]
        : undefined) ?? DEFAULT_ACTION_PILL_STYLE;

    const primaryButtonNode = (
      <Button
        size="small"
        aria-label={primaryForwardAct.label}
        disabled={loading}
        onClick={(e) => {
          e.stopPropagation();
          onActionSelect(primaryForwardAct.key);
        }}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          backgroundColor: colorToken.bg,
          color: colorToken.fg,
          borderColor: "rgba(255, 255, 255, 0.15)",
          fontSize: "var(--fs-pill)",
          fontWeight: 500,
          height: 24,
          padding: "0 8px",
        }}
      >
        {renderActionIcon(primaryForwardAct.iconName, colorToken.fg)}
        <span>{primaryForwardAct.label}</span>
      </Button>
    );

    return (
      <div
        data-testid="status-operation-split-button"
        style={{
          display: "flex",
          alignItems: "center",
          height: containerHeight,
          minHeight: containerHeight,
          padding: compact ? "0 6px" : "0 8px",
        }}
      >
        <Space.Compact size="small">
          {showActionTooltips ? (
            <Tooltip
              placement="bottom"
              arrow={false}
              mouseEnterDelay={0.18}
              styles={TOOLTIP_STYLES}
              title={renderActionTooltipContent(primaryForwardAct)}
            >
              {primaryButtonNode}
            </Tooltip>
          ) : (
            primaryButtonNode
          )}

          <Popover
            trigger={["click"]}
            placement="bottomLeft"
            open={loading ? false : open}
            onOpenChange={setOpen}
            arrow={false}
            styles={{
              root: { maxWidth: 440 },
              container: {
                backgroundColor: "#181818",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                borderRadius: "var(--radius-md, 6px)",
                padding: 8,
                boxShadow: "0 12px 32px rgba(0, 0, 0, 0.65)",
              },
            }}
            content={popoverContent}
          >
            <Button
              size="small"
              aria-label="More task status actions"
              disabled={loading}
              onClick={(e) => e.stopPropagation()}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colorToken.bg,
                color: colorToken.fg,
                borderColor: "rgba(255, 255, 255, 0.15)",
                height: 24,
                padding: "0 6px",
              }}
              icon={
                <CaretDown
                  size={11}
                  style={{
                    transform: open ? "rotate(180deg)" : "none",
                    transition: "transform 0.15s ease",
                  }}
                />
              }
            />
          </Popover>
        </Space.Compact>
      </div>
    );
  }

  // Single Menu style or when no primary forward op is present
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: containerHeight,
        minHeight: containerHeight,
        padding: compact ? "0 6px" : "0 8px",
      }}
    >
      <Popover
        trigger={["click"]}
        placement="bottomLeft"
        open={loading ? false : open}
        onOpenChange={setOpen}
        arrow={false}
        styles={{
          root: { maxWidth: 440 },
          container: {
            backgroundColor: "#181818",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            borderRadius: "var(--radius-md, 6px)",
            padding: 8,
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.65)",
          },
        }}
        content={popoverContent}
      >
        <button
          type="button"
          aria-label="Task status actions"
          onClick={(e) => e.stopPropagation()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            height: 24,
            padding: "0 8px",
            borderRadius: 4,
            border: "1px solid rgba(255, 255, 255, 0.12)",
            background: open ? "rgba(255, 255, 255, 0.08)" : "transparent",
            color: open ? "var(--text-1)" : "var(--text-3)",
            fontSize: "var(--fs-pill)",
            fontWeight: 500,
            cursor: loading ? "not-allowed" : "pointer",
            opacity: loading ? 0.5 : 1,
            transition:
              "background 0.15s ease, color 0.15s ease, border-color 0.15s ease",
          }}
          onMouseEnter={(e) => {
            if (!loading) {
              e.currentTarget.style.background = "rgba(255, 255, 255, 0.05)";
              e.currentTarget.style.color = "var(--text-2)";
            }
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = open
              ? "rgba(255, 255, 255, 0.08)"
              : "transparent";
            e.currentTarget.style.color = open
              ? "var(--text-1)"
              : "var(--text-3)";
          }}
        >
          <span>Actions</span>
          <CaretDown
            size={11}
            style={{
              transform: open ? "rotate(180deg)" : "none",
              transition: "transform 0.15s ease",
            }}
          />
        </button>
      </Popover>
    </div>
  );
}
