import {
  ArrowCounterClockwise,
  CheckCircle,
  Clock,
  HandGrabbing,
  Lightning,
  PaperPlaneTilt,
  Pause,
  Play,
  PlayCircle,
  Prohibit,
  SealCheck,
  ShareFat,
  SkipForward,
  Stop,
  UserMinus,
  UserPlus,
  UserSwitch,
  WarningCircle,
  WarningOctagon,
} from "@phosphor-icons/react";
import { createElement, type ReactNode } from "react";
import { StatusTag } from "../StatusTag";
import type { TaskActionDescriptor } from "./outlinerTypes";

export interface ActionColorToken {
  bg: string;
  fg: string;
  border?: string;
  hoverBg?: string;
}

export const DEFAULT_ACTION_PILL_STYLE: ActionColorToken = {
  bg: "#2b2b30",
  fg: "#d4d4d8",
  border: "1px solid rgba(255, 255, 255, 0.12)",
  hoverBg: "#383840",
};

/**
 * Calm dark palette for actions / operation buttons:
 * Desaturated and slightly darkened so operation buttons sit calmly on dark charcoal UI
 * and are unmistakably distinct from status badges.
 */
export const ACTION_COLOR_MAP: Record<string, ActionColorToken> = {
  magenta: {
    bg: "#831843",
    fg: "#fce7f3",
    border: "1px solid rgba(244, 114, 182, 0.3)",
    hoverBg: "#9d174d",
  },
  orange: {
    bg: "#7c2d12",
    fg: "#ffedd5",
    border: "1px solid rgba(251, 146, 60, 0.3)",
    hoverBg: "#9a3412",
  },
  yellow: {
    bg: "#713f12",
    fg: "#fef9c3",
    border: "1px solid rgba(250, 204, 21, 0.3)",
    hoverBg: "#854d0e",
  },
  brown: {
    bg: "#451a03",
    fg: "#fef3c7",
    border: "1px solid rgba(217, 119, 6, 0.3)",
    hoverBg: "#572104",
  },
  cyan: {
    bg: "#155e75",
    fg: "#cffafe",
    border: "1px solid rgba(34, 211, 238, 0.3)",
    hoverBg: "#164e63",
  },
  green: {
    bg: "#14532d",
    fg: "#dcfce7",
    border: "1px solid rgba(74, 222, 128, 0.3)",
    hoverBg: "#166534",
  },
  blue: {
    bg: "#1e3a8a",
    fg: "#dbeafe",
    border: "1px solid rgba(96, 165, 250, 0.3)",
    hoverBg: "#1e40af",
  },
  red: {
    bg: "#7f1d1d",
    fg: "#fee2e2",
    border: "1px solid rgba(248, 113, 113, 0.3)",
    hoverBg: "#991b1b",
  },
  default: DEFAULT_ACTION_PILL_STYLE,
};

export const ACTION_PILL_STYLES = ACTION_COLOR_MAP;

export function renderActionIcon(
  iconName?: string,
  colorHex?: string,
): ReactNode {
  const size = 13;
  const style = colorHex
    ? { color: colorHex, flexShrink: 0 }
    : { flexShrink: 0 };
  const props = { size, weight: "bold" as const, style };

  switch (iconName) {
    case "Lightning":
      return createElement(Lightning, props);
    case "UserPlus":
      return createElement(UserPlus, props);
    case "HandGrabbing":
      return createElement(HandGrabbing, props);
    case "Play":
      return createElement(Play, props);
    case "Stop":
      return createElement(Stop, props);
    case "UserMinus":
      return createElement(UserMinus, props);
    case "Pause":
      return createElement(Pause, props);
    case "Clock":
      return createElement(Clock, props);
    case "PlayCircle":
      return createElement(PlayCircle, props);
    case "CheckCircle":
      return createElement(CheckCircle, props);
    case "PaperPlaneTilt":
      return createElement(PaperPlaneTilt, props);
    case "SealCheck":
      return createElement(SealCheck, props);
    case "ArrowCounterClockwise":
      return createElement(ArrowCounterClockwise, props);
    case "UserSwitch":
      return createElement(UserSwitch, props);
    case "ShareFat":
      return createElement(ShareFat, props);
    case "WarningCircle":
      return createElement(WarningCircle, props);
    case "SkipForward":
      return createElement(SkipForward, props);
    case "Prohibit":
      return createElement(Prohibit, props);
    case "WarningOctagon":
      return createElement(WarningOctagon, props);
    default:
      return null;
  }
}

export const TOOLTIP_STYLES = {
  root: { maxWidth: 300, paddingInline: 10 },
  container: {
    backgroundColor: "#181818",
    border: "1px solid rgba(255, 255, 255, 0.12)",
    borderRadius: 6,
    padding: "8px 10px",
    boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
  },
};

export function renderActionTooltipContent(
  act: TaskActionDescriptor,
): ReactNode {
  const targetLabel = act.targetStatusLabel ?? act.targetStatus;
  const children: ReactNode[] = [];

  if (act.targetStatus || targetLabel) {
    children.push(
      createElement(
        "div",
        {
          key: "targetStatus",
          style: {
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            marginBottom: 2,
          },
        },
        createElement(
          "span",
          { style: { fontSize: 11, color: "var(--text-4)" } },
          "→",
        ),
        act.targetStatus
          ? createElement(StatusTag, { status: act.targetStatus })
          : createElement(
              "span",
              {
                style: {
                  fontSize: 11,
                  color: "var(--text-3)",
                  fontWeight: 500,
                },
              },
              targetLabel,
            ),
      ),
    );
  }

  if (act.specDescription) {
    children.push(
      createElement(
        "div",
        {
          key: "specDescription",
          style: {
            fontSize: "var(--fs-meta)",
            lineHeight: 1.45,
            color: "var(--text-2)",
            fontWeight: 400,
          },
        },
        act.specDescription,
      ),
    );
  }

  if (act.specSection || act.authorizedBy) {
    children.push(
      createElement(
        "div",
        {
          key: "specSection",
          style: {
            fontSize: 11,
            color: "var(--text-4)",
            marginTop: 2,
          },
        },
        `${act.specSection ?? ""}${act.authorizedBy ? ` · Allowed as ${act.authorizedBy}` : ""}`,
      ),
    );
  }

  if (act.disabled && act.disabledReason) {
    children.push(
      createElement(
        "div",
        {
          key: "disabledReason",
          style: {
            fontSize: 11,
            color: "#f87171",
            marginTop: 2,
          },
        },
        act.disabledReason,
      ),
    );
  }

  return createElement(
    "div",
    {
      style: {
        display: "flex",
        flexDirection: "column",
        gap: 4,
      },
    },
    ...children,
  );
}

export function buildTaskActionMenuItem(
  act: TaskActionDescriptor,
  loading: boolean,
  showTooltip = true,
) {
  const pillStyle =
    (act.color ? ACTION_COLOR_MAP[act.color] : undefined) ??
    DEFAULT_ACTION_PILL_STYLE;

  const content = createElement(
    "span",
    { style: { display: "flex", alignItems: "center", width: "100%" } },
    createElement(
      "span",
      {
        style: {
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "2px 8px",
          borderRadius: "var(--radius-badge, 4px)",
          backgroundColor: pillStyle.bg,
          color: pillStyle.fg,
          fontSize: "var(--fs-pill)",
          fontWeight: 500,
          lineHeight: "20px",
          whiteSpace: "nowrap",
        },
      },
      renderActionIcon(act.iconName, pillStyle.fg),
      createElement("span", null, act.label),
    ),
  );

  return {
    key: act.key,
    disabled: Boolean(act.disabled || loading),
    label: content,
  };
}
