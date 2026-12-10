export interface StatusColorToken {
  icon: string;
  pillBg: string;
  pillFg: string;
}

export interface ActionColorToken {
  bg: string;
  fg: string;
  border?: string;
  hoverBg?: string;
}

export const WS_HUMAN_TASK_STATUSES = [
  "created",
  "ready",
  "reserved",
  "in_progress",
  "suspended_ready",
  "suspended_reserved",
  "suspended_in_progress",
  "completed",
  "failed",
  "error",
  "exited",
  "obsolete",
] as const;

export type WsHumanTaskStatus = (typeof WS_HUMAN_TASK_STATUSES)[number];

export const ACTION_TONES = [
  "magenta",
  "orange",
  "yellow",
  "brown",
  "cyan",
  "green",
  "blue",
  "red",
] as const;

export type ActionTone = (typeof ACTION_TONES)[number];

export const DEFAULT_STATUS_COLORS: Record<
  WsHumanTaskStatus,
  StatusColorToken
> = {
  created: {
    icon: "#8e8e8e",
    pillBg: "#52525b",
    pillFg: "#ffffff",
  },
  ready: {
    icon: "#b7436e",
    pillBg: "#b7436e",
    pillFg: "#ffffff",
  },
  reserved: {
    icon: "#bf5427",
    pillBg: "#bf5427",
    pillFg: "#ffffff",
  },
  in_progress: {
    icon: "#e7ca08",
    pillBg: "#e7ca08",
    pillFg: "#1c1c1c",
  },
  suspended_ready: {
    icon: "#7a5b62",
    pillBg: "#7a5b62",
    pillFg: "#efe7eb",
  },
  suspended_reserved: {
    icon: "#736456",
    pillBg: "#736456",
    pillFg: "#f0ece6",
  },
  suspended_in_progress: {
    icon: "#726a4d",
    pillBg: "#726a4d",
    pillFg: "#f2f0e4",
  },
  completed: {
    icon: "#2c8645",
    pillBg: "#2c8645",
    pillFg: "#ffffff",
  },
  failed: {
    icon: "#bb4038",
    pillBg: "#bb4038",
    pillFg: "#ffffff",
  },
  error: {
    icon: "#9e312b",
    pillBg: "#9e312b",
    pillFg: "#ffffff",
  },
  exited: {
    icon: "#71717a",
    pillBg: "#3f3f46",
    pillFg: "#d4d4d8",
  },
  obsolete: {
    icon: "#71717a",
    pillBg: "#3f3f46",
    pillFg: "#d4d4d8",
  },
};

export const DEFAULT_ACTION_COLORS: Record<
  ActionTone,
  Required<ActionColorToken>
> = {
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
    bg: "#3a3128",
    fg: "#e8e2d8",
    border: "1px solid rgba(186, 170, 150, 0.3)",
    hoverBg: "#4a4036",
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
};

export interface CustomColorOverrides {
  statuses?: Partial<Record<WsHumanTaskStatus, Partial<StatusColorToken>>>;
  actions?: Partial<Record<ActionTone, Partial<ActionColorToken>>>;
}

export const CUSTOM_COLORS_STORAGE_KEY = "realm.pref.customColors";

export function loadCustomColorOverrides(): CustomColorOverrides {
  if (typeof window === "undefined" || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(CUSTOM_COLORS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as CustomColorOverrides;
  } catch {
    return {};
  }
}

export function saveCustomColorOverrides(
  overrides: CustomColorOverrides,
): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      CUSTOM_COLORS_STORAGE_KEY,
      JSON.stringify(overrides),
    );
  } catch {
    // Ignore quota or serialization errors
  }
}

export function resetCustomColorOverrides(): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.removeItem(CUSTOM_COLORS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function applyColorTokensToDocument(
  overrides?: CustomColorOverrides,
): void {
  if (typeof document === "undefined") return;
  const effectiveOverrides = overrides ?? loadCustomColorOverrides();
  const root = document.documentElement;

  for (const status of WS_HUMAN_TASK_STATUSES) {
    const def = DEFAULT_STATUS_COLORS[status];
    const user = effectiveOverrides.statuses?.[status];
    root.style.setProperty(`--status-${status}-icon`, user?.icon ?? def.icon);
    root.style.setProperty(`--status-${status}-bg`, user?.pillBg ?? def.pillBg);
    root.style.setProperty(`--status-${status}-fg`, user?.pillFg ?? def.pillFg);
  }

  for (const tone of ACTION_TONES) {
    const def = DEFAULT_ACTION_COLORS[tone];
    const user = effectiveOverrides.actions?.[tone];
    root.style.setProperty(`--action-${tone}-bg`, user?.bg ?? def.bg);
    root.style.setProperty(`--action-${tone}-fg`, user?.fg ?? def.fg);
    root.style.setProperty(
      `--action-${tone}-border`,
      user?.border ?? def.border,
    );
    root.style.setProperty(
      `--action-${tone}-hover-bg`,
      user?.hoverBg ?? def.hoverBg,
    );
  }
}

// Apply on initial module load
if (typeof document !== "undefined") {
  applyColorTokensToDocument();
}
