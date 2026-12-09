import type { CSSProperties, ReactNode } from "react";
import { FIELD_ICONS, KIND_ICONS, PriorityFlagIcon } from "./icons";
import { StatusGlyph } from "./status-glyph";
import {
  formatPriorityLabel,
  KIND_LABELS,
  PRIORITY_FLAG_COLORS,
  REALM_PALETTE,
  STATUS_LABELS,
  STATUS_SOLID_STYLES,
} from "./theme";

export interface StatusIconProps {
  status: string;
  size?: number;
  color?: string;
}

export function StatusIcon({ status, size = 16, color }: StatusIconProps) {
  return (
    <StatusGlyph status={status} size={size} {...(color ? { color } : {})} />
  );
}

export interface StatusTagProps {
  status: string;
}

export function StatusTag({ status }: StatusTagProps) {
  const palette = STATUS_SOLID_STYLES[status] ?? {
    bg: "#52525b",
    fg: "#ffffff",
  };
  const label = STATUS_LABELS[status] ?? status;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        height: 24,
        padding: "0 8px 0 6px",
        borderRadius: 4,
        fontSize: "var(--fs-pill)",
        fontWeight: 600,
        lineHeight: "24px",
        whiteSpace: "nowrap",
        backgroundColor: palette.bg,
        color: palette.fg,
      }}
    >
      <StatusIcon status={status} size={15} color="currentColor" />
      <span>{label}</span>
    </span>
  );
}

export interface ContextTagProps {
  label: string;
  muted?: boolean;
}

export function ContextTag({ label, muted = false }: ContextTagProps) {
  const palette = muted
    ? { bg: "#3f3f46", fg: "#d4d4d8" }
    : { bg: "#52525b", fg: "#ffffff" };
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        height: 24,
        padding: "0 8px 0 6px",
        borderRadius: 4,
        fontSize: "var(--fs-pill)",
        fontWeight: 600,
        lineHeight: "24px",
        whiteSpace: "nowrap",
        backgroundColor: palette.bg,
        color: palette.fg,
      }}
    >
      <KIND_ICONS.context size={15} color="currentColor" />
      <span>{label}</span>
    </span>
  );
}

export interface KindBadgeProps {
  kind: string;
}

export function KindBadge({ kind }: KindBadgeProps) {
  const label = KIND_LABELS[kind] ?? kind;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "3px 9px",
        borderRadius: 4,
        backgroundColor: "rgba(255, 255, 255, 0.06)",
        border: "1px solid rgba(255, 255, 255, 0.12)",
        color: "var(--text-2)",
        fontSize: "var(--fs-pill)",
        fontWeight: 500,
        lineHeight: "18px",
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </span>
  );
}

export interface PriorityTagProps {
  priority: string;
  showEmptyLabel?: boolean;
}

export function PriorityTag({
  priority,
  showEmptyLabel = false,
}: PriorityTagProps) {
  const normalized = priority.toLowerCase();
  if (normalized === "none") {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          fontSize: "var(--fs-control)",
          fontWeight: 500,
          color: "var(--text-3)",
          whiteSpace: "nowrap",
        }}
        title={formatPriorityLabel(priority)}
      >
        <FIELD_ICONS.priority size={15} color="var(--text-5)" />
        {showEmptyLabel && <span>{formatPriorityLabel(priority)}</span>}
      </span>
    );
  }
  const flagColor = PRIORITY_FLAG_COLORS[normalized] ?? "#71717a";
  const textColor = normalized === "low" ? "var(--text-3)" : "var(--text-2)";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: "var(--fs-control)",
        fontWeight: 500,
        color: textColor,
        whiteSpace: "nowrap",
      }}
    >
      <PriorityFlagIcon size={16} color={flagColor} />
      <span>{formatPriorityLabel(priority)}</span>
    </span>
  );
}

export interface PanelSurfaceProps {
  children: ReactNode;
  style?: CSSProperties;
  className?: string;
  "data-testid"?: string;
}

export function PanelSurface({
  children,
  style,
  className,
  "data-testid": testId,
}: PanelSurfaceProps) {
  return (
    <div
      data-testid={testId}
      className={className}
      style={{
        backgroundColor: REALM_PALETTE.bgElevated,
        border: `1px solid ${REALM_PALETTE.border}`,
        borderRadius: 8,
        padding: 12,
        ...style,
      }}
    >
      {children}
    </div>
  );
}
