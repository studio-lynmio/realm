import { type ThemeConfig, theme } from "antd";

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
  accent: "#ffef75",
  accentTextOn: "#1c1c1c",
  accentSubtle: "rgba(255, 239, 117, 0.10)",
  success: "#3fb950",
  warning: "#ffef75",
  danger: "#f85149",
  purple: "#a371f7",
} as const;

export function buildRealmAntdTheme(
  accentHex = "#ffef75",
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
  in_review: "cyan",
  completed: "success",
  failed: "error",
  error: "error",
  exited: "default",
  obsolete: "default",
  inbox: "default",
  draft: "default",
  todo: "default",
  planned: "default",
  next: "processing",
  active: "processing",
  submitted: "processing",
  paused: "warning",
  blocked: "error",
  locked: "warning",
  approved: "cyan",
  done: "success",
  published: "green",
  live: "green",
  deprecated: "orange",
  cancelled: "magenta",
  inactive: "default",
  archived: "default",
};

export const STATUS_LABELS: Record<string, string> = {
  created: "Created",
  ready: "Ready",
  reserved: "Reserved",
  suspended_ready: "Suspended",
  suspended_reserved: "Suspended",
  suspended_in_progress: "Suspended",
  failed: "Failed",
  error: "Error",
  exited: "Exited",
  obsolete: "Obsolete",
  inbox: "Inbox",
  draft: "Draft",
  todo: "Todo",
  planned: "Planned",
  next: "Next",
  in_progress: "In Progress",
  active: "Active",
  submitted: "Submitted",
  paused: "Paused",
  blocked: "Blocked",
  in_review: "In Review",
  locked: "Locked",
  approved: "Approved",
  done: "Done",
  completed: "Completed",
  published: "Published",
  live: "Live",
  deprecated: "Deprecated",
  cancelled: "Cancelled",
  inactive: "Inactive",
  archived: "Archived",
};

export const KIND_COLOR_MAP: Record<string, string> = {
  asset: "blue",
  task: "purple",
  context: "geekblue",
  participant: "cyan",
  distribution_channel: "gold",
  document: "orange",
};

export const KIND_LABELS: Record<string, string> = {
  asset: "Asset",
  task: "Task",
  context: "Context",
  participant: "Participant",
  distribution_channel: "Channel",
  document: "Document",
};

export const PRIORITY_LABELS: Record<string, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
  none: "No Priority",
};

export function formatPriorityLabel(priority: string): string {
  const normalized = priority.toLowerCase();
  return PRIORITY_LABELS[normalized] ?? priority;
}

export const PRIORITY_COLOR_MAP: Record<string, string> = {
  none: "default",
  low: "default",
  medium: "blue",
  high: "orange",
  urgent: "red",
};

export const PRIORITY_FLAG_COLORS: Record<string, string> = {
  urgent: "#ef4444",
  high: "#f59e0b",
  medium: "#38bdf8",
  low: "#71717a",
  none: "#52525b",
};

export const STATUS_ICON_COLORS: Record<string, string> = {
  created: "#8e8e8e",
  ready: "#ec4899",
  reserved: "#f97316",
  in_progress: "#eab308",
  suspended_ready: "#9d6381",
  suspended_reserved: "#9a6b49",
  suspended_in_progress: "#9c853f",
  in_review: "#06b6d4",
  completed: "#22c55e",
  failed: "#ef4444",
  error: "#dc2626",
  exited: "#71717a",
  obsolete: "#71717a",
  todo: "#8e8e8e",
  draft: "#8e8e8e",
  planned: "#8e8e8e",
  active: "#eab308",
  submitted: "#eab308",
  locked: "#06b6d4",
  paused: "#a16207",
  blocked: "#ef4444",
  done: "#22c55e",
  approved: "#22c55e",
  published: "#22c55e",
  live: "#22c55e",
  cancelled: "#71717a",
  archived: "#71717a",
  deprecated: "#71717a",
  inactive: "#71717a",
};

export const STATUS_SOLID_STYLES: Record<string, { bg: string; fg: string }> = {
  created: { bg: "#52525b", fg: "#ffffff" },
  ready: { bg: "#db2777", fg: "#ffffff" },
  reserved: { bg: "#ea580c", fg: "#ffffff" },
  in_progress: { bg: "#eab308", fg: "#1c1c1c" },
  suspended_ready: { bg: "#6f4259", fg: "#f8e9f1" },
  suspended_reserved: { bg: "#704b31", fg: "#f9ede4" },
  suspended_in_progress: { bg: "#6e5c29", fg: "#fbf5e0" },
  in_review: { bg: "#0891b2", fg: "#ffffff" },
  completed: { bg: "#16a34a", fg: "#ffffff" },
  failed: { bg: "#dc2626", fg: "#ffffff" },
  error: { bg: "#b91c1c", fg: "#ffffff" },
  exited: { bg: "#3f3f46", fg: "#d4d4d8" },
  obsolete: { bg: "#3f3f46", fg: "#d4d4d8" },
  todo: { bg: "#52525b", fg: "#ffffff" },
  draft: { bg: "#52525b", fg: "#ffffff" },
  planned: { bg: "#52525b", fg: "#ffffff" },
  active: { bg: "#eab308", fg: "#1c1c1c" },
  submitted: { bg: "#eab308", fg: "#1c1c1c" },
  locked: { bg: "#0891b2", fg: "#ffffff" },
  paused: { bg: "#78350f", fg: "#fef3c7" },
  blocked: { bg: "#dc2626", fg: "#ffffff" },
  done: { bg: "#16a34a", fg: "#ffffff" },
  approved: { bg: "#16a34a", fg: "#ffffff" },
  published: { bg: "#16a34a", fg: "#ffffff" },
  live: { bg: "#16a34a", fg: "#ffffff" },
  cancelled: { bg: "#3f3f46", fg: "#d4d4d8" },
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
