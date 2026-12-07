import { type ThemeConfig, theme } from "antd";

export const REALM_PALETTE = {
  bgBase: "#0d1117",
  bgElevated: "#161b22",
  bgHover: "#1f2630",
  border: "#30363d",
  textPrimary: "#e6edf3",
  textSecondary: "#8b949e",
  accent: "#388bfd",
  success: "#2ea043",
  warning: "#d29922",
  danger: "#f85149",
  purple: "#a371f7",
} as const;

export const REALM_ANTD_THEME: ThemeConfig = {
  algorithm: [theme.darkAlgorithm, theme.compactAlgorithm],
  token: {
    colorBgBase: REALM_PALETTE.bgBase,
    colorBgContainer: REALM_PALETTE.bgElevated,
    colorBgElevated: "#1c2128",
    colorBorder: REALM_PALETTE.border,
    colorBorderSecondary: "#21262d",
    colorPrimary: REALM_PALETTE.accent,
    colorText: REALM_PALETTE.textPrimary,
    colorTextSecondary: REALM_PALETTE.textSecondary,
    borderRadius: 6,
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  },
  components: {
    Layout: {
      headerBg: REALM_PALETTE.bgElevated,
      bodyBg: REALM_PALETTE.bgBase,
      siderBg: REALM_PALETTE.bgElevated,
    },
    Table: {
      headerBg: "#1c2128",
    },
    Drawer: {
      colorBgElevated: REALM_PALETTE.bgElevated,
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
