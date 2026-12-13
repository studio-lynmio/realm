import { areRuleGroupsEqual } from "./taskFilterEngine";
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
  columnPresetId?: string;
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
    columnPresetId: "focus",
    isBuiltIn: true,
    options: {
      groupBy: "status",
      filter: {
        combinator: "and",
        rules: [
          { field: "availability", operator: "=", value: "available" },
          { field: "actualOwner", operator: "=", value: "$me" },
        ],
      },
      showDescriptions: true,
      dimUnavailable: true,
      dimFinalized: true,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
      showContextBadge: true,
      showDependencyBadges: false,
      showSubtaskBadge: true,
      sortBy: "priority",
      sortDir: "desc",
      monochromeBullets: false,
      actionsColumnConfig: {
        includeHumanTaskOps: true,
        includeAssignmentOps: true,
        includeSourceOps: true,
        hideWhenColumnVisible: true,
        ownerOpsScope: "auto",
        displayStyle: "split",
      },
      statusColumnConfig: {
        ownerOpsScope: "auto",
      },
    },
  },
  engage: {
    id: "engage",
    name: "Engage",
    summary: "Status · Remaining",
    columnPresetId: "default",
    isBuiltIn: true,
    options: {
      groupBy: "status",
      filter: {
        combinator: "and",
        rules: [{ field: "availability", operator: "=", value: "remaining" }],
      },
      showDescriptions: true,
      dimUnavailable: true,
      dimFinalized: true,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
      showContextBadge: true,
      showDependencyBadges: false,
      showSubtaskBadge: true,
      sortBy: "manual",
      sortDir: "desc",
      monochromeBullets: false,
      actionsColumnConfig: {
        includeHumanTaskOps: true,
        includeAssignmentOps: true,
        includeSourceOps: true,
        hideWhenColumnVisible: true,
        ownerOpsScope: "auto",
        displayStyle: "split",
      },
      statusColumnConfig: {
        ownerOpsScope: "auto",
      },
    },
  },
  organize: {
    id: "organize",
    name: "Organize",
    summary: "Context · Monochrome",
    columnPresetId: "outline",
    isBuiltIn: true,
    options: {
      groupBy: "context",
      filter: {
        combinator: "and",
        rules: [],
      },
      showDescriptions: true,
      dimUnavailable: false,
      dimFinalized: true,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
      showContextBadge: true,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "manual",
      sortDir: "desc",
      monochromeBullets: true,
      actionsColumnConfig: {
        includeHumanTaskOps: true,
        includeAssignmentOps: true,
        includeSourceOps: true,
        hideWhenColumnVisible: true,
        ownerOpsScope: "auto",
        displayStyle: "split",
      },
      statusColumnConfig: {
        ownerOpsScope: "auto",
      },
    },
  },
  triage: {
    id: "triage",
    name: "Triage",
    summary: "Status · Blockers · Due · Compact",
    columnPresetId: "default",
    isBuiltIn: true,
    options: {
      groupBy: "status",
      filter: {
        combinator: "and",
        rules: [
          { field: "availability", operator: "=", value: "remaining" },
          {
            combinator: "or",
            rules: [
              { field: "lifecyclePhase", operator: "=", value: "initial" },
              {
                field: "dependency",
                operator: "in",
                value: ["blocked", "blocking"],
              },
              { field: "dueAt", operator: "<=", value: "next_48h" },
            ],
          },
        ],
      },
      showDescriptions: false,
      dimUnavailable: false,
      dimFinalized: true,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
      showContextBadge: true,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "priority",
      sortDir: "desc",
      monochromeBullets: false,
      actionsColumnConfig: {
        includeHumanTaskOps: true,
        includeAssignmentOps: true,
        includeSourceOps: true,
        hideWhenColumnVisible: true,
        ownerOpsScope: "auto",
        displayStyle: "split",
      },
      statusColumnConfig: {
        ownerOpsScope: "auto",
      },
    },
  },
  reflect: {
    id: "reflect",
    name: "Reflect",
    summary: "Context · Completed · Chronological",
    columnPresetId: "reflect",
    isBuiltIn: true,
    options: {
      groupBy: "context",
      filter: {
        combinator: "and",
        rules: [{ field: "lifecyclePhase", operator: "=", value: "final" }],
      },
      showDescriptions: false,
      dimUnavailable: false,
      dimFinalized: false,
      suspendedGroupMode: "combined",
      ownerDisplayMode: "avatar_only",
      showContextBadge: false,
      showDependencyBadges: true,
      showSubtaskBadge: true,
      sortBy: "completed_at",
      sortDir: "desc",
      monochromeBullets: false,
      actionsColumnConfig: {
        includeHumanTaskOps: true,
        includeAssignmentOps: true,
        includeSourceOps: true,
        hideWhenColumnVisible: true,
        ownerOpsScope: "auto",
        displayStyle: "split",
      },
      statusColumnConfig: {
        ownerOpsScope: "auto",
      },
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
  const isReflectPreset = presetOptions.sortBy === "completed_at";

  const sortDirMatches = isReflectPreset
    ? true
    : current.sortDir === presetOptions.sortDir;

  return (
    current.groupBy === presetOptions.groupBy &&
    areRuleGroupsEqual(current.filter, presetOptions.filter) &&
    current.showDescriptions === presetOptions.showDescriptions &&
    current.showContextBadge === presetOptions.showContextBadge &&
    current.showDependencyBadges === presetOptions.showDependencyBadges &&
    current.showSubtaskBadge === presetOptions.showSubtaskBadge &&
    current.dimUnavailable === presetOptions.dimUnavailable &&
    current.dimFinalized === presetOptions.dimFinalized &&
    current.suspendedGroupMode === presetOptions.suspendedGroupMode &&
    current.ownerDisplayMode === presetOptions.ownerDisplayMode &&
    current.sortBy === presetOptions.sortBy &&
    current.monochromeBullets === presetOptions.monochromeBullets &&
    sortDirMatches &&
    (presetOptions.actionsColumnConfig === undefined ||
      current.actionsColumnConfig === undefined ||
      JSON.stringify(current.actionsColumnConfig) ===
        JSON.stringify(presetOptions.actionsColumnConfig)) &&
    (presetOptions.statusColumnConfig === undefined ||
      current.statusColumnConfig === undefined ||
      JSON.stringify(current.statusColumnConfig) ===
        JSON.stringify(presetOptions.statusColumnConfig))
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
  columnPresetId?: string;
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
            columnPresetId:
              typeof p.columnPresetId === "string"
                ? p.columnPresetId
                : undefined,
            isBuiltIn: false,
          });
        }
      }
    }
  }
  return result;
}
