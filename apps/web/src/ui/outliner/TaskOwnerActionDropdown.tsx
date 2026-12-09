import { User } from "@phosphor-icons/react";
import { Dropdown, type MenuProps } from "antd";
import type { TaskActionDescriptor } from "./outlinerTypes";
import { buildTaskActionMenuItem } from "./TaskStatusActionPopover";

export interface TaskOwnerActionDropdownProps {
  ownerLabel: string | null;
  actions: readonly TaskActionDescriptor[];
  onActionSelect: (actionKey: string) => void;
  loading?: boolean;
  disabled?: boolean;
  isTerminal?: boolean;
}

export function TaskOwnerActionDropdown({
  ownerLabel,
  actions,
  onActionSelect,
  loading = false,
  disabled = false,
  isTerminal = false,
}: TaskOwnerActionDropdownProps) {
  const ownerActions = actions.filter((a) => a.actionScope === "owner");

  if (isTerminal || disabled || ownerActions.length === 0) {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "4px 8px",
          minHeight: 32,
        }}
      >
        {ownerLabel ? (
          <>
            <User size={14} color="var(--text-3)" style={{ flexShrink: 0 }} />
            <span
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
          <User size={14} color="var(--text-5)" style={{ flexShrink: 0 }} />
        )}
      </span>
    );
  }

  const menuItems: MenuProps["items"] = ownerActions.map((a) =>
    buildTaskActionMenuItem(a, loading),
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
      >
        {ownerLabel ? (
          <>
            <User size={14} color="var(--text-3)" style={{ flexShrink: 0 }} />
            <span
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
          <User size={14} color="var(--text-5)" style={{ flexShrink: 0 }} />
        )}
      </button>
    </Dropdown>
  );
}
