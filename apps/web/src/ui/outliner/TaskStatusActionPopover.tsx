import { Tooltip } from "antd";
import { ActionSplitButton } from "./ActionSplitButton";
import {
  ACTION_PILL_STYLES,
  DEFAULT_ACTION_PILL_STYLE,
  renderActionIcon,
  renderActionTooltipContent,
  TOOLTIP_STYLES,
} from "./actionPalette";
import type { TaskActionDescriptor } from "./outlinerTypes";
import { StatusTriggerPopover } from "./StatusTriggerPopover";

export { buildTaskActionMenuItem, renderActionIcon } from "./actionPalette";

export interface TaskStatusActionPopoverProps {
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
  triggerMode?: "tag" | "operation" | "status" | undefined;
  displayStyle?: "split" | "menu" | undefined;
  compact?: boolean | undefined;
}

export function buildSplitPillMenuItem(
  primary: TaskActionDescriptor,
  secondary: TaskActionDescriptor,
  secondaryLabelOverride: string,
  secondaryBg: string,
  secondaryFg: string,
  loading: boolean,
  onSelect: (key: string) => void,
) {
  const primaryPillStyle =
    (primary.color ? ACTION_PILL_STYLES[primary.color] : undefined) ??
    DEFAULT_ACTION_PILL_STYLE;

  const isPrimaryDisabled = Boolean(primary.disabled || loading);
  const isSecondaryDisabled = Boolean(secondary.disabled || loading);

  return {
    key: primary.key,
    disabled: isPrimaryDisabled && isSecondaryDisabled,
    label: (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          borderRadius: 4,
          overflow: "hidden",
        }}
      >
        <Tooltip
          placement="right"
          arrow={false}
          mouseEnterDelay={0.18}
          align={{ offset: [10, 0] }}
          styles={TOOLTIP_STYLES}
          title={renderActionTooltipContent(primary)}
        >
          <button
            type="button"
            disabled={isPrimaryDisabled}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(primary.key);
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
          >
            {renderActionIcon(primary.iconName, primaryPillStyle.fg)}
            <span>{primary.label}</span>
          </button>
        </Tooltip>
        <Tooltip
          placement="right"
          arrow={false}
          mouseEnterDelay={0.18}
          align={{ offset: [10, 0] }}
          styles={TOOLTIP_STYLES}
          title={renderActionTooltipContent(secondary)}
        >
          <button
            type="button"
            disabled={isSecondaryDisabled}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(secondary.key);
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
          >
            {renderActionIcon(secondary.iconName, secondaryFg)}
            <span>{secondaryLabelOverride || secondary.label}</span>
          </button>
        </Tooltip>
      </span>
    ),
  };
}

export function TaskStatusActionPopover({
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
  triggerMode = "tag",
  displayStyle,
  compact,
}: TaskStatusActionPopoverProps) {
  if (triggerMode === "operation") {
    return (
      <ActionSplitButton
        status={status}
        isTerminal={isTerminal}
        actions={actions}
        onActionSelect={onActionSelect}
        loading={loading}
        disabled={disabled}
        hideProtocolError={hideProtocolError}
        allowedScopes={allowedScopes}
        faultName={faultName}
        faultData={faultData}
        showActionTooltips={showActionTooltips}
        displayStyle={displayStyle}
        compact={compact}
      />
    );
  }

  return (
    <StatusTriggerPopover
      status={status}
      isTerminal={isTerminal}
      actions={actions}
      onActionSelect={onActionSelect}
      loading={loading}
      disabled={disabled}
      hideProtocolError={hideProtocolError}
      allowedScopes={allowedScopes}
      faultName={faultName}
      faultData={faultData}
      showActionTooltips={showActionTooltips}
    />
  );
}
