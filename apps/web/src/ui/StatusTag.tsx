import { Flag } from "@phosphor-icons/react";
import { Tag } from "antd";
import type { CSSProperties, ReactNode } from "react";
import { resolveStatusGlyph, StatusGlyph } from "./status-glyph";
import {
  formatPriorityLabel,
  KIND_COLOR_MAP,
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

export function StatusIcon({ status, size = 14, color }: StatusIconProps) {
  const preset = resolveStatusGlyph(status);
  return (
    <StatusGlyph
      ring={preset.ring}
      glyph={preset.glyph}
      color={color ?? preset.color}
      size={size}
    />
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
        height: 24,
        padding: "0 9px",
        borderRadius: 4,
        fontSize: 12.5,
        fontWeight: 600,
        lineHeight: "24px",
        whiteSpace: "nowrap",
        backgroundColor: palette.bg,
        color: palette.fg,
      }}
    >
      <StatusIcon status={status} size={13} color="currentColor" />
      <span>{label}</span>
    </span>
  );
}

export interface KindBadgeProps {
  kind: string;
}

export function KindBadge({ kind }: KindBadgeProps) {
  const color = KIND_COLOR_MAP[kind] ?? "default";
  const label = KIND_LABELS[kind] ?? kind;
  return (
    <Tag color={color} style={{ borderRadius: 4, fontSize: 12 }}>
      {label}
    </Tag>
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
        fontSize: 13,
        fontWeight: 500,
        color: textColor,
        whiteSpace: "nowrap",
      }}
    >
      <Flag size={14} weight="fill" color={flagColor} />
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
