import { type ThemeConfig, theme } from "antd";
import { DEFAULT_STATUS_COLORS } from "./colorTokens";

export const REALM_PALETTE = {
  bgBase: "#0c0c0c",
  bgHeader: "#151515",
  bgSurface: "#181818",
  bgElevated: "#222222",
  bgHover: "rgba(255, 255, 255, 0.045)",
  border: "rgba(255, 255, 255, 0.08)",
  borderStrong: "rgba(255, 255, 255, 0.16)",
  text1: "#F5F5F5",
  text2: "#dddcdc",
  text3: "#bebebe",
  text4: "#9f9f9f",
  text5: "#808080",
  textPrimary: "#F5F5F5",
  textBody: "#dddcdc",
  textSecondary: "#bebebe",
  textTertiary: "#9f9f9f",
  textMuted: "#808080",
  accent: "#ffcc00",
  accentTextOn: "#1c1c1c",
  accentSubtle: "rgba(255, 204, 0, 0.10)",
  success: "#3fb950",
  warning: "#ffef75",
  danger: "#f85149",
  purple: "#a371f7",
} as const;

export function buildRealmAntdTheme(
  accentHex = "#ffcc00",
  accentTextOn = "#121212",
): ThemeConfig {
  return {
    algorithm: [theme.darkAlgorithm],
    token: {
      fontSize: 14,
      colorBgBase: "#0c0c0c",
      colorBgContainer: "#181818",
      colorBgElevated: "#222222",
      colorBorder: "rgba(255, 255, 255, 0.08)",
      colorBorderSecondary: "rgba(255, 255, 255, 0.06)",
      colorPrimary: accentHex,
      colorTextLightSolid: "#f5f5f5",
      colorText: "#F5F5F5",
      colorTextSecondary: "#bebebe",
      colorTextTertiary: "#9f9f9f",
      colorTextQuaternary: "#808080",
      borderRadius: 4,
      borderRadiusLG: 8,
      borderRadiusSM: 4,
      fontFamily:
        '"IBM Plex Sans", "Noto Sans SC", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      fontFamilyCode:
        '"JetBrains Mono", "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    },
    components: {
      Layout: {
        headerBg: "#151515",
        bodyBg: "#0c0c0c",
        siderBg: "#151515",
      },
      Table: {
        headerBg: "#181818",
      },
      Drawer: {
        colorBgElevated: "#181818",
      },
      Modal: {
        contentBg: "#181818",
        headerBg: "#181818",
      },
      Button: {
        primaryColor: accentTextOn,
      },
      Tooltip: {
        colorBgSpotlight: "#1b1b1b",
        colorTextLightSolid: "#f5f5f5",
        borderRadius: 4,
      },
      Dropdown: {
        colorBgElevated: "#181818",
        borderRadiusLG: 6,
        borderRadiusSM: 4,
        fontSize: 14,
      },
      Menu: {
        colorBgElevated: "#181818",
        borderRadiusLG: 6,
        borderRadiusSM: 4,
        fontSize: 14,
      },
      Select: {
        colorBgElevated: "#181818",
        borderRadiusLG: 6,
        borderRadiusSM: 4,
        fontSize: 14,
      },
    },
  };
}

export const REALM_ANTD_THEME: ThemeConfig = buildRealmAntdTheme();

export const STATUS_COLOR_MAP: Record<string, string> = {
  created: "default",
  ready: "magenta",
  reserved: "orange",
  in_progress: "warning",
  suspended_ready: "warning",
  suspended_reserved: "warning",
  suspended_in_progress: "warning",
  completed: "success",
  failed: "error",
  error: "error",
  exited: "default",
  obsolete: "default",
  draft: "default",
  planned: "default",
  active: "processing",
  submitted: "processing",
  in_review: "cyan",
  locked: "warning",
  approved: "cyan",
  published: "green",
  live: "green",
  deprecated: "orange",
  inactive: "default",
  archived: "default",
};

export const STATUS_LABELS: Record<string, string> = {
  created: "Created",
  ready: "Ready",
  reserved: "Reserved",
  suspended_ready: "Suspended (Ready)",
  suspended_reserved: "Suspended (Reserved)",
  suspended_in_progress: "Suspended (In Progress)",
  failed: "Failed",
  error: "Error",
  exited: "Exited",
  obsolete: "Obsolete",
  draft: "Draft",
  planned: "Planned",
  in_progress: "In Progress",
  active: "Active",
  submitted: "Submitted",
  in_review: "In Review",
  locked: "Locked",
  approved: "Approved",
  completed: "Completed",
  published: "Published",
  live: "Live",
  deprecated: "Deprecated",
  inactive: "Inactive",
  archived: "Archived",
};

export const KIND_COLOR_MAP: Record<string, string> = {
  asset: "blue",
  task: "purple",
  context: "geekblue",
  participant: "cyan",
  creative_work: "gold",
  document: "orange",
};

export const KIND_LABELS: Record<string, string> = {
  asset: "Asset",
  task: "Task",
  context: "Context",
  participant: "Participant",
  creative_work: "Creative Work",
  document: "Document",
};

export const PRIORITY_LABELS: Record<string, string> = {
  "0": "P0 (Urgent)",
  "1": "P1 (High)",
  "2": "P2 (Medium)",
  "3": "P3 (Low)",
  none: "No Priority",
};

export function formatPriorityLabel(priority: number | string | null): string {
  if (priority === null || priority === undefined || priority === "none") {
    return PRIORITY_LABELS.none ?? "No Priority";
  }
  const key = String(priority);
  return PRIORITY_LABELS[key] ?? `P${key}`;
}

export const PRIORITY_COLOR_MAP: Record<string, string> = {
  none: "default",
  "3": "default",
  "2": "blue",
  "1": "orange",
  "0": "red",
};

export const PRIORITY_FLAG_COLORS: Record<string, string> = {
  "0": "#ef4444",
  "1": "#f59e0b",
  "2": "#38bdf8",
  "3": "#71717a",
  none: "#52525b",
};

export const STATUS_ICON_COLORS: Record<string, string> = {
  created: `var(--status-created-icon, ${DEFAULT_STATUS_COLORS.created.icon})`,
  ready: `var(--status-ready-icon, ${DEFAULT_STATUS_COLORS.ready.icon})`,
  reserved: `var(--status-reserved-icon, ${DEFAULT_STATUS_COLORS.reserved.icon})`,
  in_progress: `var(--status-in_progress-icon, ${DEFAULT_STATUS_COLORS.in_progress.icon})`,
  suspended_ready: `var(--status-suspended_ready-icon, ${DEFAULT_STATUS_COLORS.suspended_ready.icon})`,
  suspended_reserved: `var(--status-suspended_reserved-icon, ${DEFAULT_STATUS_COLORS.suspended_reserved.icon})`,
  suspended_in_progress: `var(--status-suspended_in_progress-icon, ${DEFAULT_STATUS_COLORS.suspended_in_progress.icon})`,
  in_review: "#06b6d4",
  completed: `var(--status-completed-icon, ${DEFAULT_STATUS_COLORS.completed.icon})`,
  failed: `var(--status-failed-icon, ${DEFAULT_STATUS_COLORS.failed.icon})`,
  error: `var(--status-error-icon, ${DEFAULT_STATUS_COLORS.error.icon})`,
  exited: `var(--status-exited-icon, ${DEFAULT_STATUS_COLORS.exited.icon})`,
  obsolete: `var(--status-obsolete-icon, ${DEFAULT_STATUS_COLORS.obsolete.icon})`,
  draft: "#8e8e8e",
  planned: "#8e8e8e",
  active: "#e7ca08",
  submitted: "#e7ca08",
  locked: "#06b6d4",
  approved: "#2c8645",
  published: "#2c8645",
  live: "#2c8645",
  archived: "#71717a",
  deprecated: "#71717a",
  inactive: "#71717a",
};

export const STATUS_SOLID_STYLES: Record<string, { bg: string; fg: string }> = {
  created: {
    bg: `var(--status-created-bg, ${DEFAULT_STATUS_COLORS.created.pillBg})`,
    fg: `var(--status-created-fg, ${DEFAULT_STATUS_COLORS.created.pillFg})`,
  },
  ready: {
    bg: `var(--status-ready-bg, ${DEFAULT_STATUS_COLORS.ready.pillBg})`,
    fg: `var(--status-ready-fg, ${DEFAULT_STATUS_COLORS.ready.pillFg})`,
  },
  reserved: {
    bg: `var(--status-reserved-bg, ${DEFAULT_STATUS_COLORS.reserved.pillBg})`,
    fg: `var(--status-reserved-fg, ${DEFAULT_STATUS_COLORS.reserved.pillFg})`,
  },
  in_progress: {
    bg: `var(--status-in_progress-bg, ${DEFAULT_STATUS_COLORS.in_progress.pillBg})`,
    fg: `var(--status-in_progress-fg, ${DEFAULT_STATUS_COLORS.in_progress.pillFg})`,
  },
  suspended_ready: {
    bg: `var(--status-suspended_ready-bg, ${DEFAULT_STATUS_COLORS.suspended_ready.pillBg})`,
    fg: `var(--status-suspended_ready-fg, ${DEFAULT_STATUS_COLORS.suspended_ready.pillFg})`,
  },
  suspended_reserved: {
    bg: `var(--status-suspended_reserved-bg, ${DEFAULT_STATUS_COLORS.suspended_reserved.pillBg})`,
    fg: `var(--status-suspended_reserved-fg, ${DEFAULT_STATUS_COLORS.suspended_reserved.pillFg})`,
  },
  suspended_in_progress: {
    bg: `var(--status-suspended_in_progress-bg, ${DEFAULT_STATUS_COLORS.suspended_in_progress.pillBg})`,
    fg: `var(--status-suspended_in_progress-fg, ${DEFAULT_STATUS_COLORS.suspended_in_progress.pillFg})`,
  },
  in_review: { bg: "#0891b2", fg: "#ffffff" },
  completed: {
    bg: `var(--status-completed-bg, ${DEFAULT_STATUS_COLORS.completed.pillBg})`,
    fg: `var(--status-completed-fg, ${DEFAULT_STATUS_COLORS.completed.pillFg})`,
  },
  failed: {
    bg: `var(--status-failed-bg, ${DEFAULT_STATUS_COLORS.failed.pillBg})`,
    fg: `var(--status-failed-fg, ${DEFAULT_STATUS_COLORS.failed.pillFg})`,
  },
  error: {
    bg: `var(--status-error-bg, ${DEFAULT_STATUS_COLORS.error.pillBg})`,
    fg: `var(--status-error-fg, ${DEFAULT_STATUS_COLORS.error.pillFg})`,
  },
  exited: {
    bg: `var(--status-exited-bg, ${DEFAULT_STATUS_COLORS.exited.pillBg})`,
    fg: `var(--status-exited-fg, ${DEFAULT_STATUS_COLORS.exited.pillFg})`,
  },
  obsolete: {
    bg: `var(--status-obsolete-bg, ${DEFAULT_STATUS_COLORS.obsolete.pillBg})`,
    fg: `var(--status-obsolete-fg, ${DEFAULT_STATUS_COLORS.obsolete.pillFg})`,
  },
  draft: { bg: "#52525b", fg: "#ffffff" },
  planned: { bg: "#52525b", fg: "#ffffff" },
  active: { bg: "#e7ca08", fg: "#1c1c1c" },
  submitted: { bg: "#e7ca08", fg: "#1c1c1c" },
  locked: { bg: "#0891b2", fg: "#ffffff" },
  approved: { bg: "#2c8645", fg: "#ffffff" },
  published: { bg: "#2c8645", fg: "#ffffff" },
  live: { bg: "#2c8645", fg: "#ffffff" },
  archived: { bg: "#3f3f46", fg: "#d4d4d8" },
  deprecated: { bg: "#3f3f46", fg: "#d4d4d8" },
  inactive: { bg: "#3f3f46", fg: "#d4d4d8" },
};

export const HOURS_PER_WORKDAY = 8;

export const ESTIMATE_DAY_PRESETS = [0.5, 1, 2, 3, 5] as const;

export function hoursToDays(hours: number): number {
  return Number((hours / HOURS_PER_WORKDAY).toFixed(1));
}

export function formatHoursAsDays(hours: number): string {
  return `${hoursToDays(hours)}d`;
}
