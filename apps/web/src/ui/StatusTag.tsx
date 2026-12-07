import { Tag } from "antd";
import type { CSSProperties, ReactNode } from "react";
import {
  KIND_COLOR_MAP,
  KIND_LABELS,
  PRIORITY_COLOR_MAP,
  REALM_PALETTE,
  STATUS_COLOR_MAP,
  STATUS_LABELS,
} from "./theme";

export interface StatusTagProps {
  status: string;
}

export function StatusTag({ status }: StatusTagProps) {
  const color = STATUS_COLOR_MAP[status] ?? "default";
  const label = STATUS_LABELS[status] ?? status;
  return <Tag color={color}>{label}</Tag>;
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
  const color = PRIORITY_COLOR_MAP[priority] ?? "default";
  return <Tag color={color}>{priority.toUpperCase()}</Tag>;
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
