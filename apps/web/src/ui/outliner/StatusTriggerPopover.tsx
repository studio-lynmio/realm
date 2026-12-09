import { Check, CopySimple } from "@phosphor-icons/react";
import { Popover, Tooltip } from "antd";
import { type ReactNode, useState } from "react";
import { StatusTag } from "../StatusTag";
import {
  ACTION_PILL_STYLES,
  DEFAULT_ACTION_PILL_STYLE,
  renderActionIcon,
  renderActionTooltipContent,
  TOOLTIP_STYLES,
} from "./actionPalette";
import type { TaskActionDescriptor } from "./outlinerTypes";

export const FORWARD_OPS = new Set([
  "activate",
  "start",
  "complete",
  "complete_and_request_review",
  "complete_review",
  "complete_review_approve",
  "complete_review_reject",
  "resume",
]);

export interface ActionPillProps {
  act: TaskActionDescriptor;
  loading: boolean;
  onSelect: (key: string) => void;
  showTooltip: boolean;
}

export function ActionPill({
  act,
  loading,
  onSelect,
  showTooltip,
}: ActionPillProps) {
  const pillStyle =
    (act.color ? ACTION_PILL_STYLES[act.color] : undefined) ??
    DEFAULT_ACTION_PILL_STYLE;
  const isDisabled = Boolean(act.disabled || loading);

  const button = (
    <button
      type="button"
      disabled={isDisabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!isDisabled) {
          onSelect(act.key);
        }
      }}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "2px 8px",
        border: "none",
        borderRadius: "var(--radius-badge, 4px)",
        backgroundColor: pillStyle.bg,
        color: pillStyle.fg,
        fontSize: "var(--fs-pill)",
        fontWeight: 500,
        lineHeight: "20px",
        whiteSpace: "nowrap",
        cursor: isDisabled ? "not-allowed" : "pointer",
        opacity: isDisabled ? 0.5 : 1,
        transition: "filter 0.15s ease",
      }}
      onMouseEnter={(e) => {
        if (!isDisabled) {
          e.currentTarget.style.filter = "brightness(1.12)";
        }
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.filter = "none";
      }}
    >
      {renderActionIcon(act.iconName, pillStyle.fg)}
      <span>{act.label}</span>
    </button>
  );

  if (!showTooltip) {
    return button;
  }

  return (
    <Tooltip
      placement="bottom"
      arrow={false}
      mouseEnterDelay={0.18}
      styles={TOOLTIP_STYLES}
      title={renderActionTooltipContent(act)}
    >
      {button}
    </Tooltip>
  );
}

export interface ActionSplitPillProps {
  primary: TaskActionDescriptor;
  secondary: TaskActionDescriptor;
  secondaryLabelOverride?: string;
  secondaryBg: string;
  secondaryFg: string;
  loading: boolean;
  onSelect: (key: string) => void;
  showTooltip: boolean;
}

export function ActionSplitPill({
  primary,
  secondary,
  secondaryLabelOverride,
  secondaryBg,
  secondaryFg,
  loading,
  onSelect,
  showTooltip,
}: ActionSplitPillProps) {
  const primaryPillStyle =
    (primary.color ? ACTION_PILL_STYLES[primary.color] : undefined) ??
    DEFAULT_ACTION_PILL_STYLE;

  const isPrimaryDisabled = Boolean(primary.disabled || loading);
  const isSecondaryDisabled = Boolean(secondary.disabled || loading);

  const primaryBtn = (
    <button
      type="button"
      disabled={isPrimaryDisabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!isPrimaryDisabled) {
          onSelect(primary.key);
        }
      }}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "2px 8px",
        border: "none",
        borderRadius: "4px 0 0 4px",
        backgroundColor: primaryPillStyle.bg,
        color: primaryPillStyle.fg,
        fontSize: "var(--fs-pill)",
        fontWeight: 500,
        lineHeight: "20px",
        whiteSpace: "nowrap",
        cursor: isPrimaryDisabled ? "not-allowed" : "pointer",
        opacity: isPrimaryDisabled ? 0.5 : 1,
        transition: "filter 0.15s ease",
      }}
      onMouseEnter={(e) => {
        if (!isPrimaryDisabled) {
          e.currentTarget.style.filter = "brightness(1.12)";
        }
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.filter = "none";
      }}
    >
      {renderActionIcon(primary.iconName, primaryPillStyle.fg)}
      <span>{primary.label}</span>
    </button>
  );

  const secondaryBtn = (
    <button
      type="button"
      disabled={isSecondaryDisabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!isSecondaryDisabled) {
          onSelect(secondary.key);
        }
      }}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "2px 8px",
        border: "none",
        borderLeft: "1px solid rgba(0, 0, 0, 0.28)",
        borderRadius: "0 4px 4px 0",
        backgroundColor: secondaryBg,
        color: secondaryFg,
        fontSize: "var(--fs-pill)",
        fontWeight: 500,
        lineHeight: "20px",
        whiteSpace: "nowrap",
        cursor: isSecondaryDisabled ? "not-allowed" : "pointer",
        opacity: isSecondaryDisabled ? 0.5 : 1,
        transition: "filter 0.15s ease",
      }}
      onMouseEnter={(e) => {
        if (!isSecondaryDisabled) {
          e.currentTarget.style.filter = "brightness(1.12)";
        }
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.filter = "none";
      }}
    >
      {renderActionIcon(secondary.iconName, secondaryFg)}
      <span>{secondaryLabelOverride || secondary.label}</span>
    </button>
  );

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        borderRadius: 4,
        overflow: "hidden",
      }}
    >
      {showTooltip ? (
        <Tooltip
          placement="bottom"
          arrow={false}
          mouseEnterDelay={0.18}
          styles={TOOLTIP_STYLES}
          title={renderActionTooltipContent(primary)}
        >
          {primaryBtn}
        </Tooltip>
      ) : (
        primaryBtn
      )}
      {showTooltip ? (
        <Tooltip
          placement="bottom"
          arrow={false}
          mouseEnterDelay={0.18}
          styles={TOOLTIP_STYLES}
          title={renderActionTooltipContent(secondary)}
        >
          {secondaryBtn}
        </Tooltip>
      ) : (
        secondaryBtn
      )}
    </span>
  );
}

export function FaultPopoverContent({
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

export function buildActionRows({
  filteredActions,
  loading,
  showActionTooltips,
  allowedScopes,
  onActionSelect,
  sectioned = false,
}: {
  filteredActions: readonly TaskActionDescriptor[];
  loading: boolean;
  showActionTooltips: boolean;
  allowedScopes: readonly ("status" | "owner" | "protocol")[];
  onActionSelect: (key: string) => void;
  sectioned?: boolean;
}): ReactNode {
  const row1Elements: ReactNode[] = [];
  const row2Elements: ReactNode[] = [];
  const ownerRowElements: ReactNode[] = [];
  const row3Elements: ReactNode[] = [];

  const consumedKeys = new Set<string>();

  // Row 1: Forward actions first
  const completeAct = filteredActions.find(
    (a) => a.key === "complete" || a.operation === "complete",
  );
  const reviewAct = filteredActions.find(
    (a) =>
      a.key === "complete_and_request_review" ||
      a.operation === "complete_and_request_review",
  );

  if (completeAct && reviewAct) {
    row1Elements.push(
      <ActionSplitPill
        key="complete_pair"
        primary={completeAct}
        secondary={reviewAct}
        secondaryLabelOverride="Review"
        secondaryBg="#0e7088"
        secondaryFg="#cffafe"
        loading={loading}
        onSelect={onActionSelect}
        showTooltip={showActionTooltips}
      />,
    );
    consumedKeys.add(completeAct.key);
    consumedKeys.add(reviewAct.key);
  }

  for (const act of filteredActions) {
    if (consumedKeys.has(act.key)) continue;
    if (FORWARD_OPS.has(act.operation)) {
      row1Elements.push(
        <ActionPill
          key={act.key}
          act={act}
          loading={loading}
          onSelect={onActionSelect}
          showTooltip={showActionTooltips}
        />,
      );
      consumedKeys.add(act.key);
    }
  }

  // Followed directly on Row 1 by fail and skip
  const failAct = filteredActions.find((a) => a.operation === "fail");
  if (failAct && !consumedKeys.has(failAct.key)) {
    row1Elements.push(
      <ActionPill
        key={failAct.key}
        act={failAct}
        loading={loading}
        onSelect={onActionSelect}
        showTooltip={showActionTooltips}
      />,
    );
    consumedKeys.add(failAct.key);
  }

  const skipAct = filteredActions.find((a) => a.operation === "skip");
  if (skipAct && !consumedKeys.has(skipAct.key)) {
    row1Elements.push(
      <ActionPill
        key={skipAct.key}
        act={skipAct}
        loading={loading}
        onSelect={onActionSelect}
        showTooltip={showActionTooltips}
      />,
    );
    consumedKeys.add(skipAct.key);
  }

  // Row 2: Suspend & Stop
  const suspendAct = filteredActions.find((a) => a.key === "suspend");
  const untilAct = filteredActions.find((a) => a.key === "suspend_until");

  if (
    suspendAct &&
    untilAct &&
    !consumedKeys.has(suspendAct.key) &&
    !consumedKeys.has(untilAct.key)
  ) {
    row2Elements.push(
      <ActionSplitPill
        key="suspend_pair"
        primary={suspendAct}
        secondary={untilAct}
        secondaryLabelOverride="Until"
        secondaryBg="#54280e"
        secondaryFg="#fef3c7"
        loading={loading}
        onSelect={onActionSelect}
        showTooltip={showActionTooltips}
      />,
    );
    consumedKeys.add(suspendAct.key);
    consumedKeys.add(untilAct.key);
  } else if (suspendAct && !consumedKeys.has(suspendAct.key)) {
    row2Elements.push(
      <ActionPill
        key={suspendAct.key}
        act={suspendAct}
        loading={loading}
        onSelect={onActionSelect}
        showTooltip={showActionTooltips}
      />,
    );
    consumedKeys.add(suspendAct.key);
  }

  const stopAct = filteredActions.find((a) => a.operation === "stop");
  if (stopAct && !consumedKeys.has(stopAct.key)) {
    row2Elements.push(
      <ActionPill
        key={stopAct.key}
        act={stopAct}
        loading={loading}
        onSelect={onActionSelect}
        showTooltip={showActionTooltips}
      />,
    );
    consumedKeys.add(stopAct.key);
  }

  // Owner row
  if (allowedScopes.includes("owner")) {
    const ownerActions = filteredActions.filter(
      (a) => a.actionScope === "owner" && !consumedKeys.has(a.key),
    );
    for (const act of ownerActions) {
      ownerRowElements.push(
        <ActionPill
          key={act.key}
          act={act}
          loading={loading}
          onSelect={onActionSelect}
          showTooltip={showActionTooltips}
        />,
      );
      consumedKeys.add(act.key);
    }
  }

  // Row 3: Protocol actions
  const protocolExitAct = filteredActions.find(
    (a) => a.operation === "protocol_exit",
  );
  if (protocolExitAct && !consumedKeys.has(protocolExitAct.key)) {
    row3Elements.push(
      <ActionPill
        key={protocolExitAct.key}
        act={protocolExitAct}
        loading={loading}
        onSelect={onActionSelect}
        showTooltip={showActionTooltips}
      />,
    );
    consumedKeys.add(protocolExitAct.key);
  }

  const protocolErrorAct = filteredActions.find(
    (a) => a.operation === "protocol_error",
  );
  if (protocolErrorAct && !consumedKeys.has(protocolErrorAct.key)) {
    row3Elements.push(
      <ActionPill
        key={protocolErrorAct.key}
        act={protocolErrorAct}
        loading={loading}
        onSelect={onActionSelect}
        showTooltip={showActionTooltips}
      />,
    );
    consumedKeys.add(protocolErrorAct.key);
  }

  // Fallback
  for (const act of filteredActions) {
    if (!consumedKeys.has(act.key)) {
      row1Elements.push(
        <ActionPill
          key={act.key}
          act={act}
          loading={loading}
          onSelect={onActionSelect}
          showTooltip={showActionTooltips}
        />,
      );
      consumedKeys.add(act.key);
    }
  }

  const rows: ReactNode[] = [];
  if (sectioned) {
    const hasLifecycle = row1Elements.length > 0 || row2Elements.length > 0;
    if (hasLifecycle) {
      rows.push(
        <div
          key="sec_lifecycle"
          style={{ display: "flex", flexDirection: "column", gap: 4 }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 600,
              color: "var(--text-4, #71717a)",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}
          >
            Lifecycle
          </div>
          {row1Elements.length > 0 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                flexWrap: "nowrap",
              }}
            >
              {row1Elements}
            </div>
          )}
          {row2Elements.length > 0 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                flexWrap: "nowrap",
              }}
            >
              {row2Elements}
            </div>
          )}
        </div>,
      );
    }
    if (ownerRowElements.length > 0) {
      rows.push(
        <div
          key="sec_owner"
          style={{ display: "flex", flexDirection: "column", gap: 4 }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 600,
              color: "var(--text-4, #71717a)",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}
          >
            Ownership
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexWrap: "nowrap",
            }}
          >
            {ownerRowElements}
          </div>
        </div>,
      );
    }
    if (row3Elements.length > 0) {
      rows.push(
        <div
          key="sec_protocol"
          style={{ display: "flex", flexDirection: "column", gap: 4 }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 600,
              color: "var(--text-4, #71717a)",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}
          >
            Protocol & Exit
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexWrap: "nowrap",
            }}
          >
            {row3Elements}
          </div>
        </div>,
      );
    }
  } else {
    if (row1Elements.length > 0) {
      rows.push(
        <div
          key="row1"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            flexWrap: "nowrap",
          }}
        >
          {row1Elements}
        </div>,
      );
    }
    if (row2Elements.length > 0) {
      rows.push(
        <div
          key="row2"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            flexWrap: "nowrap",
          }}
        >
          {row2Elements}
        </div>,
      );
    }
    if (ownerRowElements.length > 0) {
      rows.push(
        <div
          key="ownerRow"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            flexWrap: "nowrap",
          }}
        >
          {ownerRowElements}
        </div>,
      );
    }
    if (row3Elements.length > 0) {
      rows.push(
        <div
          key="row3"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            flexWrap: "nowrap",
          }}
        >
          {row3Elements}
        </div>,
      );
    }
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      {rows}
    </div>
  );
}

export interface StatusTriggerPopoverProps {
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
}

export function StatusTriggerPopover({
  status,
  isTerminal = false,
  actions = [],
  onActionSelect,
  loading = false,
  disabled = false,
  hideProtocolError = false,
  allowedScopes = ["status"],
  faultName,
  faultData,
  showActionTooltips = true,
}: StatusTriggerPopoverProps) {
  const [open, setOpen] = useState(false);

  const handleSelectAction = (key: string) => {
    setOpen(false);
    onActionSelect(key);
  };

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

  return (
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
      content={buildActionRows({
        filteredActions,
        loading,
        showActionTooltips,
        allowedScopes,
        onActionSelect: handleSelectAction,
      })}
    >
      <button
        type="button"
        aria-label="Task status actions"
        className="realm-cell-trigger"
        onClick={(e) => e.stopPropagation()}
      >
        <StatusTag status={status} />
      </button>
    </Popover>
  );
}
