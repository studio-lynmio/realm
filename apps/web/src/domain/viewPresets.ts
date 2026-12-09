import type { ViewOptions } from "./viewSettings";

export type BuiltInViewPresetId =
  | "focus"
  | "engage"
  | "organize"
  | "triage"
  | "reflect";
export type ActiveViewPresetId = BuiltInViewPresetId | "custom" | string;

export interface ViewPresetItem {
  id: string;
  name: string;
  summary: string;
  options: ViewOptions;
  isBuiltIn: boolean;
}

export const BUILT_IN_VIEW_PRESETS: Record<
  BuiltInViewPresetId,
  ViewPresetItem
> = {
  focus: {
    id: "focus",
    name: "Focus",
    summary: "Status · Priority · Available",
    isBuiltIn: true,
    options: {
      groupBy: "status",
      visibility: "available",
      showArchived: false,
      showClosed: false,
      showDescriptions: true,
      dimUnavailable: true,
      showContextBadge: true,
      showDependencyBadges: false,
      showSubtaskBadge: true,
      sortBy: "priority",
      sortDir: "desc",
      monochromeBullets: false,
    },
  },
  engage: {
    id: "engage",
    name: "Engage",
    summary: "Status · Remaining",
    isBuiltIn: true,
    options: {
      groupBy: "status",
      visibility: "remaining",
      showArchived: false,
      showClosed: false,
      showDescriptions: true,
      dimUnavailable: true,
      showContextBadge: true,
      showDependencyBadges: false,
      showSubtaskBadge: true,
      sortBy: "manual",
      sortDir: "desc",
      monochromeBullets: false,
    },
  },
  organize: {
    id: "organize",
    name: "Organize",
    summary: "Context · Monochrome",
    isBuiltIn: true,
    options: {
      groupBy: "context",
      visibility: "remaining",
      showArchived: false,
      showClosed: false,
      showDescriptions: true,
      dimUnavailable: false,
      showContextBadge: true,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "manual",
      sortDir: "desc",
      monochromeBullets: true,
    },
  },
  triage: {
    id: "triage",
    name: "Triage",
    summary: "Status · Blockers · Compact",
    isBuiltIn: true,
    options: {
      groupBy: "status",
      visibility: "remaining",
      showArchived: false,
      showClosed: false,
      showDescriptions: false,
      dimUnavailable: true,
      showContextBadge: true,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "manual",
      sortDir: "desc",
      monochromeBullets: false,
    },
  },
  reflect: {
    id: "reflect",
    name: "Reflect",
    summary: "Context · Completed · Chronological",
    isBuiltIn: true,
    options: {
      groupBy: "context",
      visibility: "completed",
      showArchived: false,
      showClosed: true,
      showDescriptions: false,
      dimUnavailable: false,
      showContextBadge: false,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "completed_at",
      sortDir: "desc",
      monochromeBullets: false,
    },
  },
};

export const BUILT_IN_VIEW_PRESET_LIST: readonly ViewPresetItem[] = [
  BUILT_IN_VIEW_PRESETS.focus,
  BUILT_IN_VIEW_PRESETS.engage,
  BUILT_IN_VIEW_PRESETS.organize,
  BUILT_IN_VIEW_PRESETS.triage,
  BUILT_IN_VIEW_PRESETS.reflect,
];

export const ACTIVE_VIEW_PRESET_STORAGE_KEY = "realm.activeViewPreset";
export const GLOBAL_VIEW_PRESETS_SCOPE_KEY = "global:view_presets";

export function doesViewOptionsMatchPreset(
  current: ViewOptions,
  presetOptions: ViewOptions,
): boolean {
  // If comparing against reflect, ignore sortDir so toggling between Newest / Oldest
  // doesn't unmatch reflect and turn into custom!
  const isReflectPreset =
    presetOptions.visibility === "completed" &&
    presetOptions.sortBy === "completed_at";

  const sortDirMatches = isReflectPreset
    ? true
    : current.sortDir === presetOptions.sortDir;

  return (
    current.groupBy === presetOptions.groupBy &&
    current.visibility === presetOptions.visibility &&
    current.showArchived === presetOptions.showArchived &&
    current.showClosed === presetOptions.showClosed &&
    current.showDescriptions === presetOptions.showDescriptions &&
    current.showContextBadge === presetOptions.showContextBadge &&
    current.showDependencyBadges === presetOptions.showDependencyBadges &&
    current.showSubtaskBadge === presetOptions.showSubtaskBadge &&
    current.dimUnavailable === presetOptions.dimUnavailable &&
    current.sortBy === presetOptions.sortBy &&
    current.monochromeBullets === presetOptions.monochromeBullets &&
    sortDirMatches
  );
}

export function loadActivePresetId(): ActiveViewPresetId {
  if (typeof window === "undefined" || !window.localStorage) {
    return "custom";
  }
  try {
    const raw = localStorage.getItem(ACTIVE_VIEW_PRESET_STORAGE_KEY);
    return raw && raw.trim().length > 0
      ? (raw as ActiveViewPresetId)
      : "custom";
  } catch {
    return "custom";
  }
}

export function saveActivePresetId(id: ActiveViewPresetId): void {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }
  try {
    localStorage.setItem(ACTIVE_VIEW_PRESET_STORAGE_KEY, id);
  } catch {
    // ignore local storage errors
  }
}

export interface CustomViewPreset {
  id: string;
  name: string;
  options: ViewOptions;
}

export function resolveAllViewPresets(
  records: Array<{ scopeKey: string; config: unknown }>,
): ViewPresetItem[] {
  const result: ViewPresetItem[] = [...BUILT_IN_VIEW_PRESET_LIST];
  const found = records.find(
    (r) => r.scopeKey === GLOBAL_VIEW_PRESETS_SCOPE_KEY,
  );
  if (found && typeof found.config === "object" && found.config !== null) {
    const candidate = found.config as { presets?: unknown };
    if (Array.isArray(candidate.presets)) {
      for (const p of candidate.presets) {
        if (
          typeof p === "object" &&
          p !== null &&
          typeof p.id === "string" &&
          typeof p.name === "string" &&
          typeof p.options === "object" &&
          p.options !== null
        ) {
          result.push({
            id: p.id,
            name: p.name,
            summary: "Custom global preset",
            options: p.options as ViewOptions,
            isBuiltIn: false,
          });
        }
      }
    }
  }
  return result;
}
