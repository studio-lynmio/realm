import type { RoleTier } from "./types";

export const SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY =
  "realm.pref.showTaskOperationTooltips";
export const ACCENT_COLOR_STORAGE_KEY = "realm.pref.accentColor";

export type AccentColorId =
  | "yellow"
  | "blue"
  | "violet"
  | "green"
  | "rose"
  | "white";

export interface AccentColorPreset {
  id: AccentColorId;
  label: string;
  hex: string;
  textOn: string;
  subtle: string;
  border: string;
}

export const ACCENT_COLOR_PRESETS: readonly AccentColorPreset[] = [
  {
    id: "yellow",
    label: "Industrial Yellow",
    hex: "#ffef75",
    textOn: "#121212",
    subtle: "rgba(255, 239, 117, 0.12)",
    border: "rgba(255, 239, 117, 0.28)",
  },
  {
    id: "blue",
    label: "Ice Blue",
    hex: "#38bdf8",
    textOn: "#082f49",
    subtle: "rgba(56, 189, 248, 0.12)",
    border: "rgba(56, 189, 248, 0.28)",
  },
  {
    id: "violet",
    label: "Electric Violet",
    hex: "#a78bfa",
    textOn: "#2e1065",
    subtle: "rgba(167, 139, 250, 0.12)",
    border: "rgba(167, 139, 250, 0.28)",
  },
  {
    id: "green",
    label: "Mint Green",
    hex: "#4ade80",
    textOn: "#052e16",
    subtle: "rgba(74, 222, 128, 0.12)",
    border: "rgba(74, 222, 128, 0.28)",
  },
  {
    id: "rose",
    label: "Coral Rose",
    hex: "#fb7185",
    textOn: "#4c0519",
    subtle: "rgba(251, 113, 133, 0.12)",
    border: "rgba(251, 113, 133, 0.28)",
  },
  {
    id: "white",
    label: "Monochrome White",
    hex: "#e5e5e5",
    textOn: "#121212",
    subtle: "rgba(229, 229, 229, 0.12)",
    border: "rgba(229, 229, 229, 0.28)",
  },
] as const;

export const DEFAULT_ACCENT_COLOR_ID: AccentColorId = "yellow";

export function loadAccentColor(): AccentColorPreset {
  const fallback = ACCENT_COLOR_PRESETS[0] as AccentColorPreset;
  if (typeof window === "undefined" || !window.localStorage) {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(ACCENT_COLOR_STORAGE_KEY);
    const found = ACCENT_COLOR_PRESETS.find((p) => p.id === raw);
    if (found) return found;
  } catch {
    // localStorage may throw
  }
  return fallback;
}

export function saveAccentColor(
  target: AccentColorId | AccentColorPreset,
): void {
  const id = typeof target === "string" ? target : target.id;
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(ACCENT_COLOR_STORAGE_KEY, id);
  } catch {
    // ignore
  }
}

export function getDefaultShowTaskOperationTooltips(role: RoleTier): boolean {
  return role !== "studio_admin" && role !== "studio_director";
}

export function loadShowTaskOperationTooltips(role: RoleTier): boolean {
  if (typeof window === "undefined" || !window.localStorage) {
    return getDefaultShowTaskOperationTooltips(role);
  }
  try {
    const raw = window.localStorage.getItem(
      SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY,
    );
    if (raw === "true") return true;
    if (raw === "false") return false;
  } catch {
    // localStorage may throw in restricted environments
  }
  return getDefaultShowTaskOperationTooltips(role);
}

export function saveShowTaskOperationTooltips(value: boolean): void {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(
      SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY,
      value ? "true" : "false",
    );
  } catch {
    // ignore quota/security errors
  }
}
