import { type ThemeConfig, theme } from "antd";

export const REALM_PALETTE = {
  bgBase: "#0c0c0c",
  bgHeader: "#151515",
  bgSurface: "#181818",
  bgElevated: "#222222",
  bgHover: "rgba(255, 255, 255, 0.045)",
  border: "rgba(255, 255, 255, 0.08)",
  borderStrong: "rgba(255, 255, 255, 0.16)",
  textPrimary: "#F5F5F5",
  textBody: "#dddcdc",
  textSecondary: "#acacac",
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

export const REALM_ANTD_THEME: ThemeConfig = {
  algorithm: [theme.darkAlgorithm, theme.compactAlgorithm],
  token: {
    colorBgBase: "#0c0c0c",
    colorBgContainer: "#181818",
    colorBgElevated: "#222222",
    colorBorder: "rgba(255, 255, 255, 0.08)",
    colorBorderSecondary: "rgba(255, 255, 255, 0.06)",
    colorPrimary: "#ffef75",
    colorTextLightSolid: "#1c1c1c",
    colorText: "#F5F5F5",
    colorTextSecondary: "#acacac",
    colorTextTertiary: "#9f9f9f",
    colorTextQuaternary: "#808080",
    borderRadius: 6,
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
  },
};

export const STATUS_COLOR_MAP: Record<string, string> = {
  draft: "default",
  todo: "default",
  planned: "default",
  in_progress: "processing",
  active: "processing",
  submitted: "processing",
  blocked: "error",
  in_review: "warning",
  locked: "warning",
  approved: "cyan",
  done: "success",
  completed: "success",
  published: "green",
  live: "green",
  deprecated: "orange",
  cancelled: "magenta",
  inactive: "default",
  archived: "default",
};

export const STATUS_LABELS: Record<string, string> = {
  draft: "草稿 (Draft)",
  todo: "待办 (Todo)",
  planned: "规划中 (Planned)",
  in_progress: "进行中 (In Progress)",
  active: "激活 (Active)",
  submitted: "已提交 (Submitted)",
  blocked: "阻塞 (Blocked)",
  in_review: "审核中 (In Review)",
  locked: "已锁定 (Locked)",
  approved: "已批准 (Approved)",
  done: "已完成 (Done)",
  completed: "已完结 (Completed)",
  published: "已发布 (Published)",
  live: "已上线 (Live)",
  deprecated: "已弃用 (Deprecated)",
  cancelled: "已取消 (Cancelled)",
  inactive: "未激活 (Inactive)",
  archived: "已归档 (Archived)",
};

export const KIND_COLOR_MAP: Record<string, string> = {
  asset: "blue",
  task: "purple",
  context: "geekblue",
  participant: "cyan",
  distribution_channel: "gold",
};

export const KIND_LABELS: Record<string, string> = {
  asset: "资产 Asset",
  task: "任务 Task",
  context: "上下文 Context",
  participant: "参与者 Participant",
  distribution_channel: "分发渠道 Channel",
};

export const PRIORITY_COLOR_MAP: Record<string, string> = {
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
};

export const STATUS_SOLID_STYLES: Record<string, { bg: string; fg: string }> = {
  todo: { bg: "#52525b", fg: "#ffffff" },
  draft: { bg: "#52525b", fg: "#ffffff" },
  planned: { bg: "#52525b", fg: "#ffffff" },
  in_progress: { bg: "#2563eb", fg: "#ffffff" },
  active: { bg: "#2563eb", fg: "#ffffff" },
  submitted: { bg: "#2563eb", fg: "#ffffff" },
  in_review: { bg: "#ffef75", fg: "#1c1c1c" },
  locked: { bg: "#ffef75", fg: "#1c1c1c" },
  blocked: { bg: "#dc2626", fg: "#ffffff" },
  done: { bg: "#16a34a", fg: "#ffffff" },
  approved: { bg: "#16a34a", fg: "#ffffff" },
  published: { bg: "#16a34a", fg: "#ffffff" },
  completed: { bg: "#16a34a", fg: "#ffffff" },
  live: { bg: "#16a34a", fg: "#ffffff" },
  cancelled: { bg: "#3f3f46", fg: "#d4d4d8" },
  archived: { bg: "#3f3f46", fg: "#d4d4d8" },
  deprecated: { bg: "#3f3f46", fg: "#d4d4d8" },
  inactive: { bg: "#3f3f46", fg: "#d4d4d8" },
};
