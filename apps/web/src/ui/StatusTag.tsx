import {
  CheckCircle,
  CircleDashed,
  Clock,
  Eye,
  Flag,
  Lock,
  Prohibit,
  WarningCircle,
} from "@phosphor-icons/react";
import { Tag } from "antd";
import type { CSSProperties, ReactNode } from "react";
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

export function StatusIcon({
  status,
  size = 11,
  color = "currentColor",
}: StatusIconProps) {
  switch (status) {
    case "in_progress":
    case "active":
    case "submitted":
      return <Clock size={size} weight="fill" color={color} />;
    case "in_review":
      return <Eye size={size} weight="fill" color={color} />;
    case "locked":
      return <Lock size={size} weight="fill" color={color} />;
    case "blocked":
      return <WarningCircle size={size} weight="fill" color={color} />;
    case "done":
    case "approved":
    case "published":
    case "completed":
    case "live":
      return <CheckCircle size={size} weight="fill" color={color} />;
    case "cancelled":
    case "archived":
    case "deprecated":
    case "inactive":
      return <Prohibit size={size} weight="fill" color={color} />;
    default:
      return <CircleDashed size={size} weight="fill" color={color} />;
  }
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
        height: 22,
        padding: "0 8px",
        borderRadius: 4,
        fontSize: 12,
        fontWeight: 600,
        lineHeight: "22px",
        whiteSpace: "nowrap",
        backgroundColor: palette.bg,
        color: palette.fg,
      }}
    >
      <StatusIcon status={status} size={11} />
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
    <Tag color={color} style={{ borderRadius: 4 }}>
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
  const textColor = normalized === "low" ? "#9f9f9f" : "#dddcdc";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontSize: 12,
        fontWeight: 500,
        color: textColor,
        whiteSpace: "nowrap",
      }}
    >
      <Flag size={13} weight="fill" color={flagColor} />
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
