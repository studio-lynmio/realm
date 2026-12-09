import type { SavedViewConfig, SortDirection, TaskSortBy } from "./types";

export interface ViewOptions {
  groupBy: string;
  visibility: string;
  showArchived: boolean;
  showClosed: boolean;
  showDescriptions: boolean;
  showContextBadge: boolean;
  showDependencyBadges: boolean;
  showSubtaskBadge: boolean;
  dimUnavailable: boolean;
  sortBy: TaskSortBy;
  sortDir: SortDirection;
  monochromeBullets: boolean;
}

export const DEFAULT_VIEW_OPTIONS: ViewOptions = {
  groupBy: "status",
  visibility: "remaining",
  showArchived: false,
  showClosed: false,
  showDescriptions: false,
  showContextBadge: true,
  showDependencyBadges: true,
  showSubtaskBadge: true,
  dimUnavailable: true,
  sortBy: "manual",
  sortDir: "desc",
  monochromeBullets: false,
};

export const VIEW_OPTION_LABELS: Record<keyof ViewOptions, string> = {
  groupBy: "Grouping",
  visibility: "Task Availability Filter",
  showArchived: "Show Archived Tasks",
  showClosed: "Show Closed Tasks",
  showDescriptions: "Show Descriptions",
  showContextBadge: "Show Context Badges",
  showDependencyBadges: "Show Dependency Badges",
  showSubtaskBadge: "Show Subtask Counts",
  dimUnavailable: "Dim Unavailable Tasks",
  sortBy: "Sort By",
  sortDir: "Sort Direction",
  monochromeBullets: "Monochrome Status Bullets",
};

export interface ViewOptionsDiffItem {
  key: keyof ViewOptions;
  label: string;
  sourceValue: string | boolean;
  targetValue: string | boolean;
}

export interface GlobalColumnPreset {
  id: string;
  name: string;
  visibleColumns: string[];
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
  { id: "source", label: "Source", defaultVisible: true },
];

export const DEFAULT_GLOBAL_COLUMN_PRESETS: Record<
  string,
  GlobalColumnPreset[]
> = {
  outliner: [
    {
      id: "default",
      name: "Default",
      visibleColumns: ["owner", "status", "priority", "dates", "source"],
    },
  ],
  grid: [
    {
      id: "default",
      name: "Default",
      visibleColumns: ["owner", "status", "priority", "dates", "source"],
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

  return {
    groupBy: typeof raw.groupBy === "string" ? raw.groupBy : base.groupBy,
    visibility:
      typeof raw.visibility === "string" ? raw.visibility : base.visibility,
    showArchived:
      raw.showArchived !== undefined
        ? Boolean(raw.showArchived)
        : base.showArchived,
    showClosed:
      raw.showClosed !== undefined ? Boolean(raw.showClosed) : base.showClosed,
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
    sortBy,
    sortDir,
    monochromeBullets,
  };
}

export function diffViewOptions(
  source: ViewOptions,
  target: ViewOptions,
): ViewOptionsDiffItem[] {
  const diffs: ViewOptionsDiffItem[] = [];
  const keys = Object.keys(DEFAULT_VIEW_OPTIONS) as (keyof ViewOptions)[];

  for (const key of keys) {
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
  const scopeKey = buildGlobalColumnPresetsScopeKey(viewType);
  const found = records.find((r) => r.scopeKey === scopeKey);
  if (found && typeof found.config === "object" && found.config !== null) {
    const candidate = found.config as { presets?: unknown };
    if (Array.isArray(candidate.presets) && candidate.presets.length > 0) {
      return candidate.presets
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
              : ["status", "priority", "dates", "source"];
          return {
            id: p.id as string,
            name: p.name as string,
            visibleColumns: cols,
          };
        });
    }
  }

  return (
    DEFAULT_GLOBAL_COLUMN_PRESETS[viewType] ?? [
      {
        id: "default",
        name: "Default",
        visibleColumns: ["status", "owner", "priority", "dates", "source"],
      },
    ]
  );
}
