import { User } from "@phosphor-icons/react";
import { Dropdown, type MenuProps, Tooltip } from "antd";
import type { TaskActionDescriptor } from "./outlinerTypes";
import { buildTaskActionMenuItem } from "./TaskStatusActionPopover";

export interface TaskOwnerActionDropdownProps {
  ownerLabel: string | null;
  actions: readonly TaskActionDescriptor[];
  onActionSelect: (actionKey: string) => void;
  loading?: boolean;
  disabled?: boolean;
  isTerminal?: boolean;
  showActionTooltips?: boolean | undefined;
  displayMode?: "avatar_only" | "avatar_name" | undefined;
  compact?: boolean | undefined;
}

export function TaskOwnerActionDropdown({
  ownerLabel,
  actions,
  onActionSelect,
  loading = false,
  disabled = false,
  isTerminal = false,
  showActionTooltips = true,
  displayMode = "avatar_only",
  compact = false,
}: TaskOwnerActionDropdownProps) {
  const ownerActions = actions.filter((a) => a.actionScope === "owner");

  const avatarDiameter = compact ? 24 : 28;
  const avatarFontSize = compact ? 11 : 12;
  const unassignedIconSize = compact ? 18 : 20;

  const avatarOnlyContent = (
    <Tooltip title={ownerLabel ?? "Unassigned"}>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        {ownerLabel ? (
          <span
            style={{
              width: avatarDiameter,
              height: avatarDiameter,
              borderRadius: "50%",
              backgroundColor: "rgba(255, 255, 255, 0.12)",
              color: "var(--text-1)",
              fontSize: avatarFontSize,
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              textTransform: "uppercase",
              lineHeight: 1,
            }}
          >
            {ownerLabel.trim() ? (
              ownerLabel.trim().slice(0, 1).toUpperCase()
            ) : (
              <User size={Math.round(avatarDiameter * 0.6)} />
            )}
          </span>
        ) : (
          <User
            size={unassignedIconSize}
            color="var(--text-5)"
            style={{ flexShrink: 0 }}
          />
        )}
      </span>
    </Tooltip>
  );

  const renderContent = () => {
    if (displayMode === "avatar_only") {
      return avatarOnlyContent;
    }
    return ownerLabel ? (
      <>
        <User size={18} color="var(--text-3)" style={{ flexShrink: 0 }} />
        <span
          title={ownerLabel}
          style={{
            fontSize: "var(--fs-control)",
            color: "var(--text-2)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {ownerLabel}
        </span>
      </>
    ) : (
      <User size={18} color="var(--text-5)" style={{ flexShrink: 0 }} />
    );
  };

  if (isTerminal || disabled || ownerActions.length === 0) {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent:
            displayMode === "avatar_only" ? "center" : "flex-start",
          gap: 8,
          padding: "0 8px",
          minHeight: compact ? 36 : 42,
          width: "100%",
          maxWidth: "100%",
          minWidth: 0,
          overflow: "hidden",
        }}
      >
        {renderContent()}
      </span>
    );
  }

  const menuItems: MenuProps["items"] = ownerActions.map((a) =>
    buildTaskActionMenuItem(a, loading, showActionTooltips),
  );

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
        aria-label="Task owner actions"
        className="realm-cell-trigger"
        onClick={(e) => e.stopPropagation()}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent:
            displayMode === "avatar_only" ? "center" : "flex-start",
          gap: 8,
          maxWidth: "100%",
          minWidth: 0,
          overflow: "hidden",
        }}
      >
        {renderContent()}
      </button>
    </Dropdown>
  );
}
