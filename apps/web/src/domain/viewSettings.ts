import {
  areRuleGroupsEqual,
  legacyVisibilityToRuleGroup,
  normalizeRuleGroup,
  type RuleGroupType,
} from "./taskFilterEngine";
import type {
  ActionsColumnConfig,
  OwnerDisplayMode,
  SavedViewConfig,
  SortDirection,
  StatusColumnConfig,
  SuspendedGroupMode,
  TaskSortBy,
} from "./types";

export {
  areRuleGroupsEqual,
  legacyVisibilityToRuleGroup,
  normalizeRuleGroup,
} from "./taskFilterEngine";
export type {
  ActionsColumnConfig,
  OwnerDisplayMode,
  StatusColumnConfig,
  SuspendedGroupMode,
} from "./types";

export const DEFAULT_ACTIONS_COLUMN_CONFIG: ActionsColumnConfig = {
  includeHumanTaskOps: true,
  includeAssignmentOps: true,
  includeSourceOps: true,
  hideWhenColumnVisible: true,
  ownerOpsScope: "auto",
  displayStyle: "split",
};

export const DEFAULT_STATUS_COLUMN_CONFIG: StatusColumnConfig = {
  ownerOpsScope: "auto",
};

export interface ViewOptions {
  groupBy: string;
  filter: RuleGroupType;
  showDescriptions: boolean;
  showContextBadge: boolean;
  showDependencyBadges: boolean;
  showSubtaskBadge: boolean;
  dimUnavailable: boolean;
  dimFinalized: boolean;
  suspendedGroupMode: SuspendedGroupMode;
  ownerDisplayMode: OwnerDisplayMode;
  sortBy: TaskSortBy;
  sortDir: SortDirection;
  monochromeBullets: boolean;
  actionsColumnConfig?: ActionsColumnConfig;
  statusColumnConfig?: StatusColumnConfig;
}

export const DEFAULT_VIEW_OPTIONS: ViewOptions = {
  groupBy: "status",
  filter: {
    combinator: "and",
    rules: [{ field: "availability", operator: "=", value: "remaining" }],
  },
  showDescriptions: false,
  showContextBadge: true,
  showDependencyBadges: true,
  showSubtaskBadge: true,
  dimUnavailable: true,
  dimFinalized: true,
  suspendedGroupMode: "combined",
  ownerDisplayMode: "avatar_only",
  sortBy: "manual",
  sortDir: "desc",
  monochromeBullets: false,
  actionsColumnConfig: DEFAULT_ACTIONS_COLUMN_CONFIG,
  statusColumnConfig: DEFAULT_STATUS_COLUMN_CONFIG,
};

export const NEUTRAL_VIEW_OPTIONS: ViewOptions = {
  groupBy: "none",
  sortBy: "manual",
  sortDir: "desc",
  filter: { combinator: "and", rules: [] },
  showDescriptions: true,
  showContextBadge: true,
  showDependencyBadges: true,
  showSubtaskBadge: true,
  dimUnavailable: true,
  dimFinalized: true,
  monochromeBullets: false,
  ownerDisplayMode: "avatar_only",
  suspendedGroupMode: "combined",
  actionsColumnConfig: DEFAULT_ACTIONS_COLUMN_CONFIG,
  statusColumnConfig: DEFAULT_STATUS_COLUMN_CONFIG,
};

export const VIEW_OPTION_LABELS: Record<keyof ViewOptions, string> = {
  groupBy: "Grouping",
  filter: "Filter Rules",
  showDescriptions: "Show Descriptions",
  showContextBadge: "Show Context Badges",
  showDependencyBadges: "Show Dependency Badges",
  showSubtaskBadge: "Show Subtask Counts",
  dimUnavailable: "Dim Unavailable Tasks",
  dimFinalized: "Dim Finalized Tasks",
  suspendedGroupMode: "Suspended Task Grouping",
  ownerDisplayMode: "Owner Display Mode",
  sortBy: "Sort By",
  sortDir: "Sort Direction",
  monochromeBullets: "Monochrome Status Bullets",
  actionsColumnConfig: "Actions Column Config",
  statusColumnConfig: "Status Column Config",
};

export interface ViewOptionsDiffItem {
  key: keyof ViewOptions;
  label: string;
  sourceValue: unknown;
  targetValue: unknown;
}

export interface GlobalColumnPreset {
  id: string;
  name: string;
  visibleColumns: string[];
  columnSizing?: Record<string, number> | undefined;
  isDefault?: boolean;
}

export interface GlobalColumnPresetsConfig {
  presets: GlobalColumnPreset[];
}

export interface ColumnDefinitionOption {
  id: string;
  label: string;
  defaultVisible: boolean;
  pinned?: boolean;
}

export const OUTLINER_COLUMN_OPTIONS: ColumnDefinitionOption[] = [
  { id: "name", label: "Task", defaultVisible: true, pinned: true },
  { id: "owner", label: "Owner", defaultVisible: true },
  { id: "status", label: "Status", defaultVisible: true },
  { id: "priority", label: "Priority", defaultVisible: true },
  { id: "dates", label: "Dates", defaultVisible: true },
  { id: "estimate", label: "Estimate", defaultVisible: false },
  { id: "source", label: "Source", defaultVisible: false },
  { id: "actions", label: "More Actions", defaultVisible: true },
];

export const DEFAULT_GLOBAL_COLUMN_PRESETS: Record<
  string,
  GlobalColumnPreset[]
> = {
  outliner: [
    {
      id: "default",
      name: "Default",
      visibleColumns: ["owner", "status", "priority", "dates", "actions"],
      isDefault: true,
    },
    {
      id: "focus",
      name: "Focus",
      visibleColumns: ["priority", "dates", "actions"],
      isDefault: true,
    },
    {
      id: "outline",
      name: "Outline",
      visibleColumns: [],
      isDefault: true,
    },
    {
      id: "reflect",
      name: "Reflect",
      visibleColumns: ["owner", "status", "dates"],
      isDefault: true,
    },
  ],
  grid: [
    {
      id: "default",
      name: "Default",
      visibleColumns: ["owner", "status", "priority", "dates", "source"],
      isDefault: true,
    },
  ],
};

export const VIEW_OPTIONS_CLIPBOARD_KEY = "realm.viewOptionsClipboard";

export function buildViewScopeKey(
  domain: string,
  perspectiveId: string,
  contextId: string | null,
  viewType: string,
): string {
  if (contextId) {
    return `context:${contextId}:${viewType}`;
  }
  return `${domain}:${perspectiveId}:${viewType}`;
}

export function buildLegacyViewScopeKey(
  domain: string,
  perspectiveId: string,
  contextId: string | null,
): string {
  if (contextId) {
    return `context:${contextId}`;
  }
  return `${domain}:${perspectiveId}`;
}

export function buildGlobalColumnPresetsScopeKey(viewType: string): string {
  return `global:column_presets:${viewType}`;
}

export function buildCollapsedTasksStorageKey(
  userAuth: { sub?: string | null; role?: string },
  domain: string,
  perspectiveId: string,
  contextId: string | null,
): string {
  const userIdentifier = userAuth.sub ?? userAuth.role ?? "anonymous";
  const scopeSegment = contextId
    ? `context:${contextId}`
    : `${domain}:${perspectiveId}`;
  return `realm.collapsedTasks.${userIdentifier}.${scopeSegment}`;
}

type NormalizedSavedViewSource = Partial<SavedViewConfig> & {
  actionsColumnConfig?: ActionsColumnConfig;
  statusColumnConfig?: StatusColumnConfig;
};

export function normalizeViewSettings(
  raw?: Partial<SavedViewConfig> | null,
  fallback?: Partial<ViewOptions>,
): ViewOptions {
  const base: ViewOptions = {
    ...DEFAULT_VIEW_OPTIONS,
    ...fallback,
  };

  if (!raw) {
    return base;
  }

  const rawConfig = raw as NormalizedSavedViewSource;

  // Handle filter with legacy visibility fallback and normalizeRuleGroup
  let filter = base.filter;
  if (
    raw.filter &&
    typeof raw.filter === "object" &&
    Array.isArray(raw.filter.rules)
  ) {
    filter = normalizeRuleGroup(raw.filter);
  } else if (typeof raw.visibility === "string") {
    filter = legacyVisibilityToRuleGroup(
      raw.visibility,
      Boolean(raw.showClosed),
    );
  }

  // Handle showDescriptions with legacy showNotes fallback
  const showDescriptions =
    raw.showDescriptions !== undefined
      ? Boolean(raw.showDescriptions)
      : raw.showNotes !== undefined
        ? Boolean(raw.showNotes)
        : base.showDescriptions;

  const sortBy: TaskSortBy =
    raw.sortBy === "priority" ||
    raw.sortBy === "completed_at" ||
    raw.sortBy === "manual"
      ? raw.sortBy
      : base.sortBy;

  const sortDir: SortDirection =
    raw.sortDir === "asc" || raw.sortDir === "desc"
      ? raw.sortDir
      : base.sortDir;

  const monochromeBullets =
    raw.monochromeBullets !== undefined
      ? Boolean(raw.monochromeBullets)
      : base.monochromeBullets;

  const dimFinalized =
    raw.dimFinalized !== undefined
      ? Boolean(raw.dimFinalized)
      : base.dimFinalized;

  const suspendedGroupMode: SuspendedGroupMode =
    raw.suspendedGroupMode === "with_source" ? "with_source" : "combined";

  const ownerDisplayMode: OwnerDisplayMode =
    raw.ownerDisplayMode === "avatar_name" ? "avatar_name" : "avatar_only";

  const actionsColumnConfig: ActionsColumnConfig = {
    includeHumanTaskOps:
      rawConfig.actionsColumnConfig?.includeHumanTaskOps !== undefined
        ? Boolean(rawConfig.actionsColumnConfig.includeHumanTaskOps)
        : (base.actionsColumnConfig?.includeHumanTaskOps ?? true),
    includeAssignmentOps: (() => {
      const rawActions = rawConfig.actionsColumnConfig as
        | (Partial<ActionsColumnConfig> & { includeOwnerOps?: boolean })
        | undefined;
      if (rawActions?.includeAssignmentOps !== undefined) {
        return Boolean(rawActions.includeAssignmentOps);
      }
      if (rawActions?.includeOwnerOps !== undefined) {
        return Boolean(rawActions.includeOwnerOps);
      }
      return base.actionsColumnConfig?.includeAssignmentOps ?? true;
    })(),
    includeSourceOps:
      rawConfig.actionsColumnConfig?.includeSourceOps !== undefined
        ? Boolean(rawConfig.actionsColumnConfig.includeSourceOps)
        : (base.actionsColumnConfig?.includeSourceOps ?? true),
    hideWhenColumnVisible:
      rawConfig.actionsColumnConfig?.hideWhenColumnVisible !== undefined
        ? Boolean(rawConfig.actionsColumnConfig.hideWhenColumnVisible)
        : (base.actionsColumnConfig?.hideWhenColumnVisible ?? true),
    ownerOpsScope:
      rawConfig.actionsColumnConfig?.ownerOpsScope === "always" ||
      rawConfig.actionsColumnConfig?.ownerOpsScope === "never" ||
      rawConfig.actionsColumnConfig?.ownerOpsScope === "auto"
        ? rawConfig.actionsColumnConfig.ownerOpsScope
        : (base.actionsColumnConfig?.ownerOpsScope ?? "auto"),
    displayStyle:
      rawConfig.actionsColumnConfig?.displayStyle === "menu" ? "menu" : "split",
  };

  const statusColumnConfig: StatusColumnConfig = {
    ownerOpsScope:
      rawConfig.statusColumnConfig?.ownerOpsScope === "always" ||
      rawConfig.statusColumnConfig?.ownerOpsScope === "never" ||
      rawConfig.statusColumnConfig?.ownerOpsScope === "auto"
        ? rawConfig.statusColumnConfig.ownerOpsScope
        : (base.statusColumnConfig?.ownerOpsScope ?? "auto"),
  };

  const rawGroupBy =
    typeof raw.groupBy === "string" ? raw.groupBy : base.groupBy;
  const groupBy = rawGroupBy === "stage" ? "lifecyclePhase" : rawGroupBy;

  return {
    groupBy,
    filter,
    showDescriptions,
    showContextBadge:
      raw.showContextBadge !== undefined
        ? Boolean(raw.showContextBadge)
        : base.showContextBadge,
    showDependencyBadges:
      raw.showDependencyBadges !== undefined
        ? Boolean(raw.showDependencyBadges)
        : base.showDependencyBadges,
    showSubtaskBadge:
      raw.showSubtaskBadge !== undefined
        ? Boolean(raw.showSubtaskBadge)
        : base.showSubtaskBadge,
    dimUnavailable:
      raw.dimUnavailable !== undefined
        ? Boolean(raw.dimUnavailable)
        : base.dimUnavailable,
    dimFinalized,
    suspendedGroupMode,
    ownerDisplayMode,
    sortBy,
    sortDir,
    monochromeBullets,
    actionsColumnConfig,
    statusColumnConfig,
  };
}

export function diffViewOptions(
  source: ViewOptions,
  target: ViewOptions,
): ViewOptionsDiffItem[] {
  const diffs: ViewOptionsDiffItem[] = [];
  const keys = Object.keys(DEFAULT_VIEW_OPTIONS) as (keyof ViewOptions)[];

  for (const key of keys) {
    if (key === "filter") {
      if (!areRuleGroupsEqual(source.filter, target.filter)) {
        diffs.push({
          key,
          label: VIEW_OPTION_LABELS.filter,
          sourceValue: JSON.stringify(source.filter),
          targetValue: JSON.stringify(target.filter),
        });
      }
      continue;
    }

    if (key === "actionsColumnConfig" || key === "statusColumnConfig") {
      const srcVal = JSON.stringify(source[key] ?? null);
      const tgtVal = JSON.stringify(target[key] ?? null);
      if (srcVal !== tgtVal) {
        diffs.push({
          key,
          label: VIEW_OPTION_LABELS[key] ?? key,
          sourceValue: source[key],
          targetValue: target[key],
        });
      }
      continue;
    }

    if (source[key] !== target[key]) {
      diffs.push({
        key,
        label: VIEW_OPTION_LABELS[key] ?? key,
        sourceValue: source[key],
        targetValue: target[key],
      });
    }
  }

  return diffs;
}

export function copyViewOptionsToClipboard(options: ViewOptions): void {
  try {
    localStorage.setItem(VIEW_OPTIONS_CLIPBOARD_KEY, JSON.stringify(options));
  } catch (err) {
    console.warn("Failed to copy view options to localStorage clipboard", err);
  }
}

export function readViewOptionsClipboard(): ViewOptions | null {
  try {
    const raw = localStorage.getItem(VIEW_OPTIONS_CLIPBOARD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null) {
      return normalizeViewSettings(parsed);
    }
    return null;
  } catch (err) {
    console.warn(
      "Failed to read view options from localStorage clipboard",
      err,
    );
    return null;
  }
}

export function resolveGlobalColumnPresets(
  records: Array<{ scopeKey: string; config: unknown }>,
  viewType: string,
): GlobalColumnPreset[] {
  const builtInDefaults = DEFAULT_GLOBAL_COLUMN_PRESETS[viewType] ?? [
    {
      id: "default",
      name: "Default",
      visibleColumns: ["owner", "status", "priority", "dates", "actions"],
      isDefault: true,
    },
  ];
  const builtInIds = new Set(builtInDefaults.map((d) => d.id));
  const scopeKey = buildGlobalColumnPresetsScopeKey(viewType);
  const found = records.find((r) => r.scopeKey === scopeKey);
  if (found && typeof found.config === "object" && found.config !== null) {
    const candidate = found.config as { presets?: unknown };
    if (Array.isArray(candidate.presets) && candidate.presets.length > 0) {
      const saved = candidate.presets
        .filter(
          (p): p is Record<string, unknown> =>
            typeof p === "object" &&
            p !== null &&
            typeof p.id === "string" &&
            typeof p.name === "string",
        )
        .map((p) => {
          const cols = Array.isArray(p.visibleColumns)
            ? (p.visibleColumns as string[])
            : Array.isArray(p.visible)
              ? (p.visible as string[])
              : ["owner", "status", "priority", "dates", "actions"];
          const isDefault =
            builtInIds.has(p.id as string) || Boolean(p.isDefault);
          return {
            id: p.id as string,
            name: p.name as string,
            visibleColumns: cols,
            ...(typeof p.columnSizing === "object" && p.columnSizing !== null
              ? { columnSizing: p.columnSizing as Record<string, number> }
              : {}),
            ...(isDefault ? { isDefault: true } : {}),
          };
        });
      const savedIds = new Set(saved.map((p) => p.id));
      const missingBuiltIns = builtInDefaults.filter(
        (d) => !savedIds.has(d.id),
      );
      return [...saved, ...missingBuiltIns];
    }
  }

  return builtInDefaults;
}
