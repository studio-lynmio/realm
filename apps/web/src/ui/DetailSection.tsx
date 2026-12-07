import type { ButtonHTMLAttributes, ReactNode } from "react";
import { IconCaretRight } from "./icons";

export interface DetailSectionHeaderProps {
  icon?: ReactNode;
  title: ReactNode;
  extra?: ReactNode;
  collapsed?: boolean;
  onToggle?: () => void;
  toggleAriaLabel?: string;
  marginBottom?: number;
}

export function DetailSectionHeader({
  icon,
  title,
  extra,
  collapsed = false,
  onToggle,
  toggleAriaLabel = "Toggle section",
  marginBottom = 8,
}: DetailSectionHeaderProps) {
  return (
    <div
      className="realm-detail-row"
      style={{
        marginBottom: collapsed ? 0 : marginBottom,
      }}
    >
      {onToggle ? (
        <button
          type="button"
          aria-label={toggleAriaLabel}
          onClick={onToggle}
          className="realm-detail-row__icon"
          style={{
            border: "none",
            background: "transparent",
            color: "var(--text-3)",
            cursor: "pointer",
            padding: 0,
          }}
        >
          <span
            style={{
              display: "inline-flex",
              transform: collapsed ? "rotate(0deg)" : "rotate(90deg)",
              transition: "transform 0.15s ease",
            }}
          >
            {icon ?? <IconCaretRight size={13} />}
          </span>
        </button>
      ) : (
        <span
          className="realm-detail-row__icon"
          style={{ color: "var(--text-3)" }}
        >
          {icon}
        </span>
      )}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          minWidth: 0,
          fontSize: "var(--fs-section)",
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>{title}</div>
        {extra}
      </div>
    </div>
  );
}

export interface DetailActionRowProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: ReactNode;
  label: ReactNode;
}

export function DetailActionRow({
  icon,
  label,
  className,
  style,
  type = "button",
  ...rest
}: DetailActionRowProps) {
  return (
    <button
      type={type}
      className={
        className
          ? `realm-add-task-btn realm-detail-row ${className}`
          : "realm-add-task-btn realm-detail-row"
      }
      style={{
        width: "100%",
        textAlign: "left",
        fontSize: "var(--fs-section)",
        fontWeight: 500,
        color: "var(--text-2)",
        padding: "6px 0",
        ...style,
      }}
      {...rest}
    >
      <span className="realm-detail-row__icon">{icon}</span>
      <span>{label}</span>
    </button>
  );
}
