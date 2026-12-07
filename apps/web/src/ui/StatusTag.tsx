import { Flag } from "@phosphor-icons/react";
import type { CSSProperties, ReactNode } from "react";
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
        gap: 6,
        height: 26,
        padding: "0 10px",
        borderRadius: 4,
        fontSize: "var(--fs-pill)",
        fontWeight: 600,
        lineHeight: "26px",
        whiteSpace: "nowrap",
        backgroundColor: palette.bg,
        color: palette.fg,
      }}
    >
      <StatusIcon status={status} size={16} color="currentColor" />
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
}

export function PriorityTag({ priority }: PriorityTagProps) {
  const normalized = priority.toLowerCase();
  const flagColor = PRIORITY_FLAG_COLORS[normalized] ?? "#71717a";
  const textColor = normalized === "low" ? "var(--text-4)" : "var(--text-2)";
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
      <Flag size={15} weight="fill" color={flagColor} />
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
