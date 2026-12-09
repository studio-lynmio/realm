import type { RoleTier } from "./types";

export const SHOW_TASK_OPERATION_TOOLTIPS_STORAGE_KEY =
  "realm.pref.showTaskOperationTooltips";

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
