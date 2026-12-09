import { Dropdown, type MenuProps } from "antd";
import type { ReactNode } from "react";
import { IconChevronDown } from "./icons";

export type SplitButtonVariant = "primary" | "accent-subtle" | "default";

export interface SplitButtonProps {
  label: ReactNode;
  onClick: () => void;
  menu?: MenuProps | undefined;
  menuAriaLabel?: string | undefined;
  variant?: SplitButtonVariant | undefined;
  height?: number | undefined;
  disabled?: boolean | undefined;
}

export function SplitButton({
  label,
  onClick,
  menu,
  menuAriaLabel = "More options",
  variant = "primary",
  height = 28,
  disabled = false,
}: SplitButtonProps) {
  const hasMenu = Boolean(menu?.items && menu.items.length > 0);

  return (
    <div
      className={`realm-split-btn realm-split-btn--${variant}`}
      style={{ height }}
    >
      <button
        type="button"
        className="realm-split-btn__main"
        disabled={disabled}
        onClick={onClick}
      >
        {label}
      </button>

      {hasMenu && menu && (
        <Dropdown
          trigger={["click"]}
          placement="bottomRight"
          disabled={disabled}
          menu={menu}
        >
          <button
            type="button"
            aria-label={menuAriaLabel}
            className="realm-split-btn__arrow"
            disabled={disabled}
          >
            <IconChevronDown size={11} />
          </button>
        </Dropdown>
      )}
    </div>
  );
}
