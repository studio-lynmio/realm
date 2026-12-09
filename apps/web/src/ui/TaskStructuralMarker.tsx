import {
  Diamond,
  EnvelopeSimple,
  GearSix,
  Hand,
  Scroll,
  Table,
  User,
} from "@phosphor-icons/react";
import { Tooltip } from "antd";
import type { CSSProperties, ReactNode } from "react";

export const TASK_STRUCTURAL_MARKER_LABELS: Record<string, string> = {
  abstract_task: "Abstract Task",
  user_task: "User Task",
  manual_task: "Manual Task",
  service_task: "Service Task",
  script_task: "Script Task",
  business_rule_task: "Business Rule Task",
  send_task: "Send Task",
  receive_task: "Receive Task",
  milestone: "Milestone",
};

export function getTaskStructuralIcon(
  structuralClass?: string | null,
  size = 13,
): ReactNode {
  switch (structuralClass) {
    case "user_task":
      return <User size={size} />;
    case "manual_task":
      return <Hand size={size} />;
    case "service_task":
      return <GearSix size={size} />;
    case "script_task":
      return <Scroll size={size} />;
    case "business_rule_task":
      return <Table size={size} />;
    case "send_task":
      return <EnvelopeSimple size={size} weight="fill" />;
    case "receive_task":
      return <EnvelopeSimple size={size} />;
    case "milestone":
      return <Diamond size={size} weight="bold" />;
    default:
      return null;
  }
}

export interface TaskStructuralMarkerProps {
  structuralClass?: string | null | undefined;
  size?: number | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  showTooltip?: boolean | undefined;
}

export function TaskStructuralMarker({
  structuralClass,
  size = 13,
  className,
  style,
  showTooltip = true,
}: TaskStructuralMarkerProps) {
  if (
    !structuralClass ||
    structuralClass === "abstract_task" ||
    structuralClass === "task"
  ) {
    return null;
  }

  const icon = getTaskStructuralIcon(structuralClass, size);
  if (!icon) return null;

  const label =
    TASK_STRUCTURAL_MARKER_LABELS[structuralClass] ?? structuralClass;

  const badge = (
    <span
      role="img"
      className={
        className
          ? `realm-task-structural-marker ${className}`
          : "realm-task-structural-marker"
      }
      aria-label={label}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--text-3, rgba(255, 255, 255, 0.45))",
        flexShrink: 0,
        lineHeight: 1,
        ...style,
      }}
    >
      {icon}
    </span>
  );

  if (showTooltip) {
    return (
      <Tooltip title={label} placement="top">
        {badge}
      </Tooltip>
    );
  }

  return badge;
}
