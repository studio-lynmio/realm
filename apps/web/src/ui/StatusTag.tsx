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
  KIND_COLOR_MAP,
  KIND_LABELS,
  PRIORITY_FLAG_COLORS,
  REALM_PALETTE,
  STATUS_LABELS,
  STATUS_SOLID_STYLES,
} from "./theme";

export interface StatusTagProps {
  status: string;
}

function renderStatusIcon(status: string): ReactNode {
  switch (status) {
    case "in_progress":
    case "active":
    case "submitted":
      return <Clock size={11} weight="fill" />;
    case "in_review":
      return <Eye size={11} weight="fill" />;
    case "locked":
      return <Lock size={11} weight="fill" />;
    case "blocked":
      return <WarningCircle size={11} weight="fill" />;
    case "done":
    case "approved":
    case "published":
    case "completed":
    case "live":
      return <CheckCircle size={11} weight="fill" />;
    case "cancelled":
    case "archived":
    case "deprecated":
    case "inactive":
      return <Prohibit size={11} weight="fill" />;
    default:
      return <CircleDashed size={11} weight="fill" />;
  }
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
        padding: "2px 8px",
        borderRadius: 5,
        fontSize: 11,
        fontWeight: 700,
        lineHeight: "18px",
        whiteSpace: "nowrap",
        backgroundColor: palette.bg,
        color: palette.fg,
      }}
    >
      {renderStatusIcon(status)}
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
  return <Tag color={color}>{label}</Tag>;
}

export interface PriorityTagProps {
  priority: string;
}

export function PriorityTag({ priority }: PriorityTagProps) {
  const normalized = priority.toLowerCase();
  const color = PRIORITY_FLAG_COLORS[normalized] ?? "#71717a";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontSize: 12,
        fontWeight: 500,
        color,
        whiteSpace: "nowrap",
      }}
    >
      <Flag size={13} weight="fill" color={color} />
      <span>{priority.toUpperCase()}</span>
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
