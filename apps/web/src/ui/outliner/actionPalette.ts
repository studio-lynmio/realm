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
import { type ActionColorToken, DEFAULT_ACTION_COLORS } from "../colorTokens";
import { StatusTag } from "../StatusTag";
import type { TaskActionDescriptor } from "./outlinerTypes";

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
    bg: `var(--action-magenta-bg, ${DEFAULT_ACTION_COLORS.magenta.bg})`,
    fg: `var(--action-magenta-fg, ${DEFAULT_ACTION_COLORS.magenta.fg})`,
    border: `var(--action-magenta-border, ${DEFAULT_ACTION_COLORS.magenta.border})`,
    hoverBg: `var(--action-magenta-hover-bg, ${DEFAULT_ACTION_COLORS.magenta.hoverBg})`,
  },
  orange: {
    bg: `var(--action-orange-bg, ${DEFAULT_ACTION_COLORS.orange.bg})`,
    fg: `var(--action-orange-fg, ${DEFAULT_ACTION_COLORS.orange.fg})`,
    border: `var(--action-orange-border, ${DEFAULT_ACTION_COLORS.orange.border})`,
    hoverBg: `var(--action-orange-hover-bg, ${DEFAULT_ACTION_COLORS.orange.hoverBg})`,
  },
  yellow: {
    bg: `var(--action-yellow-bg, ${DEFAULT_ACTION_COLORS.yellow.bg})`,
    fg: `var(--action-yellow-fg, ${DEFAULT_ACTION_COLORS.yellow.fg})`,
    border: `var(--action-yellow-border, ${DEFAULT_ACTION_COLORS.yellow.border})`,
    hoverBg: `var(--action-yellow-hover-bg, ${DEFAULT_ACTION_COLORS.yellow.hoverBg})`,
  },
  brown: {
    bg: `var(--action-brown-bg, ${DEFAULT_ACTION_COLORS.brown.bg})`,
    fg: `var(--action-brown-fg, ${DEFAULT_ACTION_COLORS.brown.fg})`,
    border: `var(--action-brown-border, ${DEFAULT_ACTION_COLORS.brown.border})`,
    hoverBg: `var(--action-brown-hover-bg, ${DEFAULT_ACTION_COLORS.brown.hoverBg})`,
  },
  cyan: {
    bg: `var(--action-cyan-bg, ${DEFAULT_ACTION_COLORS.cyan.bg})`,
    fg: `var(--action-cyan-fg, ${DEFAULT_ACTION_COLORS.cyan.fg})`,
    border: `var(--action-cyan-border, ${DEFAULT_ACTION_COLORS.cyan.border})`,
    hoverBg: `var(--action-cyan-hover-bg, ${DEFAULT_ACTION_COLORS.cyan.hoverBg})`,
  },
  green: {
    bg: `var(--action-green-bg, ${DEFAULT_ACTION_COLORS.green.bg})`,
    fg: `var(--action-green-fg, ${DEFAULT_ACTION_COLORS.green.fg})`,
    border: `var(--action-green-border, ${DEFAULT_ACTION_COLORS.green.border})`,
    hoverBg: `var(--action-green-hover-bg, ${DEFAULT_ACTION_COLORS.green.hoverBg})`,
  },
  blue: {
    bg: `var(--action-blue-bg, ${DEFAULT_ACTION_COLORS.blue.bg})`,
    fg: `var(--action-blue-fg, ${DEFAULT_ACTION_COLORS.blue.fg})`,
    border: `var(--action-blue-border, ${DEFAULT_ACTION_COLORS.blue.border})`,
    hoverBg: `var(--action-blue-hover-bg, ${DEFAULT_ACTION_COLORS.blue.hoverBg})`,
  },
  red: {
    bg: `var(--action-red-bg, ${DEFAULT_ACTION_COLORS.red.bg})`,
    fg: `var(--action-red-fg, ${DEFAULT_ACTION_COLORS.red.fg})`,
    border: `var(--action-red-border, ${DEFAULT_ACTION_COLORS.red.border})`,
    hoverBg: `var(--action-red-hover-bg, ${DEFAULT_ACTION_COLORS.red.hoverBg})`,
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
