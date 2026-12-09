import { Button, Dropdown, type MenuProps, Tooltip } from "antd";
import { useEffect, useMemo } from "react";
import {
  IconCalendar,
  IconCheck,
  IconChevronDown,
  IconColumns,
  IconFilter,
  IconGear,
  IconGrid,
  IconGroup,
  IconKanban,
  IconMore,
  IconPage,
  IconPin,
  IconSearch,
  KIND_ICONS,
} from "./icons";

export interface TopBarColumnPreset {
  id: string;
  name: string;
  visibleColumns: string[];
  isDefault?: boolean;
}

export interface TopBarColumnOption {
  id: string;
  label: string;
  pinned?: boolean;
}

export interface TopBarViewPresetItem {
  id: string;
  name: string;
  summary?: string;
  isBuiltIn?: boolean;
}

export const TOP_BAR_COLUMN_OPTIONS: readonly TopBarColumnOption[] = [
  { id: "code", label: "Code", pinned: true },
  { id: "name", label: "Task", pinned: true },
  { id: "owner", label: "Owner" },
  { id: "status", label: "Status" },
  { id: "priority", label: "Priority" },
  { id: "dates", label: "Dates" },
  { id: "estimate", label: "Estimate" },
  { id: "source", label: "Source" },
];

export type TopBarViewMode =
  | "outliner"
  | "grid"
  | "kanban"
  | "calendar"
  | "pages";
export type SubtasksDisplayMode = "expanded" | "collapsed";

export interface ViewTopBarOption<T extends string = string> {
  label: string;
  value: T;
}

export interface ViewTopBarProps {
  viewMode: TopBarViewMode;
  viewOptions: ReadonlyArray<ViewTopBarOption<TopBarViewMode>>;
  onChangeViewMode: (mode: TopBarViewMode) => void;
  showTaskControls: boolean;
  showOutlinerControls: boolean;
  groupBy: string;
  groupByOptions: ReadonlyArray<ViewTopBarOption>;
  onChangeGroupBy: (groupBy: string) => void;
  subtasksDisplayMode?: SubtasksDisplayMode;
  onChangeSubtasksDisplayMode?: (mode: SubtasksDisplayMode) => void;
  visibility: string;
  visibilityOptions: ReadonlyArray<ViewTopBarOption>;
  onChangeVisibility: (visibility: string) => void;
  showClosed: boolean;
  onToggleShowClosed: () => void;
  showArchived: boolean;
  onToggleShowArchived: () => void;
  dimUnavailable?: boolean;
  onToggleDimUnavailable?: () => void;
  showNotes?: boolean;
  onToggleShowNotes?: () => void;
  showContextBadge?: boolean;
  onToggleShowContextBadge?: () => void;
  showDependencyBadges?: boolean;
  onToggleShowDependencyBadges?: () => void;
  showSubtaskBadge?: boolean;
  onToggleShowSubtaskBadge?: () => void;
  sortDir?: "asc" | "desc";
  onToggleSortDir?: () => void;
  monochromeBullets?: boolean;
  onToggleMonochromeBullets?: () => void;
  statusGroupOrder?: "desc" | "asc";
  onToggleStatusGroupOrder?: () => void;
  isViewDirty?: boolean;
  autosaveView?: boolean;
  onSaveView?: () => void;
  onToggleAutosaveView?: () => void;
  onRevertView?: () => void;
  isCustomPinned?: boolean;
  onTogglePinCustom?: () => void;
  globalColumnPresets?: TopBarColumnPreset[];
  columnOptions?: readonly TopBarColumnOption[];
  activeColumnPresetId?: string;
  onSelectColumnPreset?: (id: string) => void;
  visibleColumns?: string[];
  onToggleColumn?: (columnId: string) => void;
  onUpdateColumnPreset?: (id: string) => void;
  onResetColumnPreset?: (id: string) => void;
  onDeleteColumnPreset?: (id: string) => void;
  onCreateColumnPreset?: () => void;
  onCopyViewOptions?: () => void;
  onPasteViewOptions?: () => void;
  hasClipboardViewOptions?: boolean;
  onOpenPushModal?: () => void;
  canPushToChildren?: boolean;
  onOpenPullModal?: () => void;
  canPullFromParent?: boolean;
  activePresetId?: string;
  isPresetModified?: boolean;
  viewPresets?: TopBarViewPresetItem[];
  onSelectPreset?: (id: string) => void;
  onResetToActivePreset?: () => void;
  onSaveCurrentToContextCustom?: () => void;
  onSaveCurrentAsNewPreset?: () => void;
  onDeleteCustomPreset?: (id: string) => void;
  newLabel?: string;
  onClickNew: () => void;
}

function renderViewIcon(mode: TopBarViewMode) {
  switch (mode) {
    case "outliner":
      return <KIND_ICONS.task size={15} />;
    case "grid":
      return <IconGrid size={15} />;
    case "kanban":
      return <IconKanban size={15} />;
    case "calendar":
      return <IconCalendar size={15} />;
    case "pages":
      return <IconPage size={15} />;
  }
}

function areSetsEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((item) => setB.has(item));
}

export function ViewTopBar({
  viewMode,
  viewOptions,
  onChangeViewMode,
  showTaskControls,
  showOutlinerControls,
  groupBy,
  groupByOptions,
  onChangeGroupBy,
  visibility,
  visibilityOptions,
  onChangeVisibility,
  showClosed,
  onToggleShowClosed,
  showArchived,
  onToggleShowArchived,
  dimUnavailable = true,
  onToggleDimUnavailable,
  showNotes = true,
  onToggleShowNotes,
  showContextBadge = true,
  onToggleShowContextBadge,
  showDependencyBadges = true,
  onToggleShowDependencyBadges,
  showSubtaskBadge = true,
  onToggleShowSubtaskBadge,
  sortDir = "desc",
  onToggleSortDir,
  monochromeBullets = false,
  onToggleMonochromeBullets,
  statusGroupOrder = "desc",
  onToggleStatusGroupOrder,
  isViewDirty = false,
  autosaveView = false,
  onSaveView,
  onToggleAutosaveView,
  onRevertView,
  isCustomPinned = false,
  onTogglePinCustom,
  globalColumnPresets = [],
  columnOptions = TOP_BAR_COLUMN_OPTIONS,
  activeColumnPresetId = "default",
  onSelectColumnPreset,
  visibleColumns = ["status", "priority", "dates", "source"],
  onToggleColumn,
  onUpdateColumnPreset,
  onResetColumnPreset,
  onDeleteColumnPreset,
  onCreateColumnPreset,
  onCopyViewOptions,
  onPasteViewOptions,
  hasClipboardViewOptions = false,
  onOpenPushModal,
  canPushToChildren = false,
  onOpenPullModal,
  canPullFromParent = false,
  activePresetId = "custom",
  isPresetModified = false,
  viewPresets = [],
  onSelectPreset,
  onResetToActivePreset,
  onSaveCurrentToContextCustom,
  onSaveCurrentAsNewPreset,
  onDeleteCustomPreset,
  newLabel = "New",
  onClickNew,
}: ViewTopBarProps) {
  useEffect(() => {
    if (!isViewDirty || autosaveView || !onSaveView) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        const active = document.activeElement;
        if (
          active &&
          (active.tagName === "INPUT" ||
            active.tagName === "TEXTAREA" ||
            active.getAttribute("contenteditable") === "true")
        ) {
          return;
        }
        e.preventDefault();
        onSaveView();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [autosaveView, isViewDirty, onSaveView]);

  const currentGroupLabel =
    groupByOptions.find((o) => o.value === groupBy)?.label ?? groupBy;
  const currentVisibilityLabel =
    visibilityOptions.find((o) => o.value === visibility)?.label ?? visibility;

  const activePresetItem = useMemo(
    () => viewPresets.find((p) => p.id === activePresetId),
    [viewPresets, activePresetId],
  );
  const presetLabel =
    activePresetId === "custom"
      ? "Custom"
      : (activePresetItem?.name ?? "Preset");

  const presetMenuItems = useMemo<NonNullable<MenuProps["items"]>>(() => {
    const items: NonNullable<MenuProps["items"]> = [];
    const builtIns = viewPresets.filter((p) => p.isBuiltIn);
    const customs = viewPresets.filter((p) => !p.isBuiltIn);

    for (const p of builtIns) {
      items.push({
        key: `preset:${p.id}`,
        label: (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              minWidth: 180,
              width: "100%",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span
                style={{
                  fontWeight: activePresetId === p.id ? 600 : 400,
                  color: "var(--text-1)",
                }}
              >
                {p.name}
              </span>
              {p.summary && (
                <span
                  style={{
                    fontSize: "var(--fs-meta)",
                    color: "var(--text-4)",
                  }}
                >
                  {p.summary}
                </span>
              )}
            </span>
            {activePresetId === p.id && <IconCheck size={12} />}
          </span>
        ),
      });
    }

    if (customs.length > 0) {
      items.push({ type: "divider" as const });
      for (const p of customs) {
        items.push({
          key: `preset:${p.id}`,
          label: (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 16,
                minWidth: 180,
                width: "100%",
              }}
            >
              <span
                style={{
                  fontWeight: activePresetId === p.id ? 600 : 400,
                  color: "var(--text-1)",
                }}
              >
                {p.name}
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                {activePresetId === p.id && <IconCheck size={12} />}
                {onDeleteCustomPreset && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCustomPreset(p.id);
                    }}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "var(--text-4)",
                      cursor: "pointer",
                      fontSize: 14,
                      padding: "0 2px",
                      lineHeight: 1,
                    }}
                    title="Delete preset"
                  >
                    ×
                  </button>
                )}
              </span>
            </span>
          ),
        });
      }
    }

    items.push({ type: "divider" as const });
    items.push({
      key: "custom",
      label: (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            minWidth: 180,
            width: "100%",
          }}
        >
          <span
            style={{
              display: "inline-flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            <span
              style={{
                fontWeight: activePresetId === "custom" ? 600 : 400,
                color: "var(--text-1)",
              }}
            >
              Custom
            </span>
            <span
              style={{
                fontSize: "var(--fs-meta)",
                color: "var(--text-4)",
              }}
            >
              Saved to this context
            </span>
          </span>
          {activePresetId === "custom" && <IconCheck size={12} />}
        </span>
      ),
    });

    if (isPresetModified) {
      items.push({ type: "divider" as const });
      if (onSaveCurrentToContextCustom) {
        items.push({
          key: "save-to-context",
          label: (
            <span style={{ color: "var(--accent-yellow)" }}>
              Save to this context (Custom)
            </span>
          ),
        });
      }
      if (onResetToActivePreset) {
        items.push({
          key: "reset-to-preset",
          label: `Reset to ${activePresetItem?.name ?? "Preset"}`,
        });
      }
    }

    if (onSaveCurrentAsNewPreset) {
      items.push({ type: "divider" as const });
      items.push({
        key: "save-as-preset",
        label: "+ Save current as preset…",
      });
    }

    return items;
  }, [
    viewPresets,
    activePresetId,
    isPresetModified,
    activePresetItem,
    onDeleteCustomPreset,
    onSaveCurrentToContextCustom,
    onResetToActivePreset,
    onSaveCurrentAsNewPreset,
  ]);

  const filterLabel = useMemo(() => {
    const parts: string[] = [];
    if (showTaskControls) {
      parts.push(currentVisibilityLabel);
    }
    if (showClosed) parts.push("Closed");
    if (showArchived) parts.push("Archived");
    if (parts.length === 0) return "Filter";
    return `Filter: ${parts.join(" · ")}`;
  }, [showTaskControls, currentVisibilityLabel, showClosed, showArchived]);

  const isFilterActive =
    (showTaskControls && visibility !== "remaining") ||
    showClosed ||
    showArchived;

  const isCustomMode = activePresetId === "custom";

  const activeColumnPresetItem = useMemo(
    () => globalColumnPresets.find((p) => p.id === activeColumnPresetId),
    [globalColumnPresets, activeColumnPresetId],
  );

  const isColumnPresetModified = useMemo(() => {
    if (!activeColumnPresetItem) return false;
    return !areSetsEqual(visibleColumns, activeColumnPresetItem.visibleColumns);
  }, [visibleColumns, activeColumnPresetItem]);

  const columnsMenuItems = useMemo<NonNullable<MenuProps["items"]>>(() => {
    const items: NonNullable<MenuProps["items"]> = [];

    for (const preset of globalColumnPresets) {
      const isMatch = areSetsEqual(visibleColumns, preset.visibleColumns);
      items.push({
        key: `preset:${preset.id}`,
        label: (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              minWidth: 160,
              width: "100%",
            }}
          >
            <span>{preset.name}</span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              {isMatch && <IconCheck size={12} />}
              {onDeleteColumnPreset &&
                !preset.isDefault &&
                preset.id !== "default" && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteColumnPreset(preset.id);
                    }}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "var(--text-4)",
                      cursor: "pointer",
                      fontSize: 14,
                      padding: "0 2px",
                      lineHeight: 1,
                    }}
                    title="Delete preset"
                  >
                    ×
                  </button>
                )}
            </span>
          </span>
        ),
      });
    }

    if (isColumnPresetModified && activeColumnPresetItem) {
      items.push({ type: "divider" as const });
      if (onUpdateColumnPreset) {
        items.push({
          key: "update-column-preset",
          label: (
            <span style={{ color: "var(--accent-yellow)" }}>
              Update "{activeColumnPresetItem.name}"
            </span>
          ),
        });
      }
      if (onResetColumnPreset) {
        items.push({
          key: "reset-column-preset",
          label: `Reset to "${activeColumnPresetItem.name}"`,
        });
      }
    }

    items.push({ type: "divider" as const });

    for (const col of columnOptions) {
      const isPinned = col.pinned;
      const isVisible = isPinned || visibleColumns.includes(col.id);
      items.push({
        key: `column:${col.id}`,
        ...(isPinned ? { disabled: true } : {}),
        label: (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              minWidth: 160,
              width: "100%",
            }}
          >
            <span>
              {col.label} {isPinned ? "(Pinned)" : ""}
            </span>
            {isVisible && <IconCheck size={12} />}
          </span>
        ),
      });
    }

    if (onCreateColumnPreset) {
      items.push({ type: "divider" as const });
      items.push({
        key: "create-preset",
        label: "+ New column preset…",
      });
    }

    return items;
  }, [
    globalColumnPresets,
    visibleColumns,
    onDeleteColumnPreset,
    isColumnPresetModified,
    activeColumnPresetItem,
    onUpdateColumnPreset,
    onResetColumnPreset,
    columnOptions,
    onCreateColumnPreset,
  ]);

  return (
    <header style={{ marginBottom: 2 }}>
      {/* Tier 1: View Switcher Bar */}
      <div
        role="tablist"
        aria-label="View modes"
        style={{
          height: 44,
          display: "flex",
          alignItems: "center",
          gap: 20,
          borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
        }}
      >
        {viewOptions.map((opt) => {
          const isActive = opt.value === viewMode;
          return (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`realm-view-tab${isActive ? " realm-view-tab--active" : ""}`}
              onClick={() => onChangeViewMode(opt.value)}
            >
              {renderViewIcon(opt.value)}
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tier 2: View Controls Bar */}
      {viewMode !== "pages" && (
        <div
          style={{
            height: 36,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          {/* LEFT: [ Preset ▾ ] and Progressive Disclosure if Custom */}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {viewPresets.length > 0 && (
              <Dropdown
                trigger={["click"]}
                menu={{
                  items: presetMenuItems,
                  onClick: ({ key }) => {
                    if (key === "custom") {
                      onSelectPreset?.("custom");
                    } else if (key === "save-to-context") {
                      onSaveCurrentToContextCustom?.();
                    } else if (key === "reset-to-preset") {
                      onResetToActivePreset?.();
                    } else if (key === "save-as-preset") {
                      onSaveCurrentAsNewPreset?.();
                    } else if (key.startsWith("preset:")) {
                      onSelectPreset?.(key.slice("preset:".length));
                    }
                  },
                }}
              >
                <button
                  type="button"
                  aria-label="View preset"
                  className={`realm-control-pill${isPresetModified ? " realm-control-pill--active" : ""}`}
                >
                  <span>{presetLabel}</span>
                  {isPresetModified && (
                    <span
                      style={{
                        display: "inline-block",
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        backgroundColor: "var(--accent-yellow)",
                        marginLeft: 4,
                      }}
                    />
                  )}
                  <span
                    style={{
                      marginLeft: 2,
                      opacity: 0.7,
                      display: "inline-flex",
                    }}
                  >
                    <IconChevronDown size={11} />
                  </span>
                </button>
              </Dropdown>
            )}

            {showOutlinerControls &&
              (groupBy === "status" || groupBy === "stage") &&
              onToggleStatusGroupOrder && (
                <button
                  type="button"
                  aria-label="Toggle status group ordering"
                  className="realm-control-pill"
                  onClick={onToggleStatusGroupOrder}
                >
                  <span>
                    {statusGroupOrder === "asc" ? "↑ Workflow" : "↓ Progress"}
                  </span>
                </button>
              )}

            {activePresetId === "reflect" && onToggleSortDir && (
              <button
                type="button"
                aria-label="Toggle sort direction"
                className="realm-control-pill"
                onClick={onToggleSortDir}
              >
                <span>{sortDir === "asc" ? "↑ Oldest" : "↓ Newest"}</span>
              </button>
            )}

            {isCustomMode && (
              <>
                {onTogglePinCustom && (
                  <Tooltip
                    title={
                      isCustomPinned
                        ? "Pinned to Custom (ignores global preset)"
                        : "Pin Custom view for this context"
                    }
                  >
                    <button
                      type="button"
                      aria-label={
                        isCustomPinned
                          ? "Pinned to Custom (ignores global preset)"
                          : "Pin Custom view for this context"
                      }
                      className={`realm-control-pill${isCustomPinned ? " realm-control-pill--active" : ""}`}
                      style={{ padding: "0 8px" }}
                      onClick={onTogglePinCustom}
                    >
                      <IconPin size={14} />
                    </button>
                  </Tooltip>
                )}

                {showOutlinerControls && (
                  <Dropdown
                    trigger={["click"]}
                    menu={{
                      selectedKeys: [groupBy],
                      items: groupByOptions.map((opt) => ({
                        key: opt.value,
                        label: opt.label,
                      })),
                      onClick: ({ key }) => onChangeGroupBy(key),
                    }}
                  >
                    <button
                      type="button"
                      aria-label="Group by"
                      className={`realm-control-pill${groupBy !== "none" ? " realm-control-pill--active" : ""}`}
                    >
                      <IconGroup size={14} />
                      <span>{`Group: ${currentGroupLabel}`}</span>
                    </button>
                  </Dropdown>
                )}

                {/* Consolidated Filter Pill */}
                <Dropdown
                  trigger={["click"]}
                  menu={{
                    items: [
                      ...(showTaskControls
                        ? [
                            ...visibilityOptions.map((opt) => ({
                              key: `vis:${opt.value}`,
                              label: (
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 16,
                                    width: "100%",
                                  }}
                                >
                                  <span>{opt.label}</span>
                                  {opt.value === visibility && (
                                    <IconCheck size={12} />
                                  )}
                                </span>
                              ),
                            })),
                            { type: "divider" as const },
                          ]
                        : []),
                      {
                        key: "toggle-archived",
                        label: (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 16,
                              width: "100%",
                            }}
                          >
                            <span>Show Archived</span>
                            {showArchived && <IconCheck size={12} />}
                          </span>
                        ),
                      },
                      {
                        key: "toggle-closed",
                        label: (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 16,
                              width: "100%",
                            }}
                          >
                            <span>Show Closed</span>
                            {showClosed && <IconCheck size={12} />}
                          </span>
                        ),
                      },
                    ],
                    onClick: ({ key }) => {
                      if (key.startsWith("vis:")) {
                        onChangeVisibility(key.slice("vis:".length));
                      } else if (key === "toggle-archived") {
                        onToggleShowArchived();
                      } else if (key === "toggle-closed") {
                        onToggleShowClosed();
                      }
                    },
                  }}
                >
                  <button
                    type="button"
                    aria-label="Filter"
                    className={`realm-control-pill${isFilterActive ? " realm-control-pill--active" : ""}`}
                  >
                    <IconFilter size={14} />
                    <span>{filterLabel}</span>
                  </button>
                </Dropdown>

                {/* ⋯ (Display) Button */}
                <Dropdown
                  trigger={["click"]}
                  menu={{
                    items: [
                      {
                        key: "toggle-descriptions",
                        label: (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 16,
                              width: "100%",
                            }}
                          >
                            <span>Show Descriptions</span>
                            {showNotes && <IconCheck size={12} />}
                          </span>
                        ),
                      },
                      {
                        key: "toggle-context-badge",
                        label: (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 16,
                              width: "100%",
                            }}
                          >
                            <span>Show Context badge</span>
                            {showContextBadge && <IconCheck size={12} />}
                          </span>
                        ),
                      },
                      {
                        key: "toggle-dep-badges",
                        label: (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 16,
                              width: "100%",
                            }}
                          >
                            <span>Show Dependency badges</span>
                            {showDependencyBadges && <IconCheck size={12} />}
                          </span>
                        ),
                      },
                      {
                        key: "toggle-subtask-badge",
                        label: (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 16,
                              width: "100%",
                            }}
                          >
                            <span>Show Subtask count</span>
                            {showSubtaskBadge && <IconCheck size={12} />}
                          </span>
                        ),
                      },
                      {
                        key: "toggle-dim",
                        label: (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 16,
                              width: "100%",
                            }}
                          >
                            <span>Dim Unavailable</span>
                            {dimUnavailable && <IconCheck size={12} />}
                          </span>
                        ),
                      },
                      {
                        key: "toggle-monochrome",
                        label: (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 16,
                              width: "100%",
                            }}
                          >
                            <span>Monochrome status icons</span>
                            {monochromeBullets && <IconCheck size={12} />}
                          </span>
                        ),
                      },
                    ],
                    onClick: ({ key }) => {
                      if (key === "toggle-descriptions") {
                        onToggleShowNotes?.();
                      } else if (key === "toggle-context-badge") {
                        onToggleShowContextBadge?.();
                      } else if (key === "toggle-dep-badges") {
                        onToggleShowDependencyBadges?.();
                      } else if (key === "toggle-subtask-badge") {
                        onToggleShowSubtaskBadge?.();
                      } else if (key === "toggle-dim") {
                        onToggleDimUnavailable?.();
                      } else if (key === "toggle-monochrome") {
                        onToggleMonochromeBullets?.();
                      }
                    },
                  }}
                >
                  <button
                    type="button"
                    aria-label="Display options"
                    className="realm-control-pill"
                    style={{ padding: "0 8px" }}
                  >
                    <IconMore size={16} />
                  </button>
                </Dropdown>

                {/* ⚙ Custom Settings dropdown */}
                <Dropdown
                  trigger={["click"]}
                  menu={{
                    items: [
                      ...(onToggleAutosaveView
                        ? [
                            {
                              key: "autosave",
                              label: (
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 16,
                                    width: "100%",
                                  }}
                                >
                                  <span>Autosave view</span>
                                  {autosaveView && <IconCheck size={12} />}
                                </span>
                              ),
                            },
                            { type: "divider" as const },
                          ]
                        : []),
                      {
                        key: "copy-options",
                        label: "Copy view options",
                      },
                      {
                        key: "paste-options",
                        disabled: !hasClipboardViewOptions,
                        label: "Paste view options",
                      },
                      {
                        key: "push-options",
                        disabled: !canPushToChildren,
                        label: "Push to children…",
                      },
                      {
                        key: "pull-options",
                        disabled: !canPullFromParent,
                        label: "Pull from parent…",
                      },
                    ],
                    onClick: ({ key }) => {
                      if (key === "autosave") {
                        onToggleAutosaveView?.();
                      } else if (key === "copy-options") {
                        onCopyViewOptions?.();
                      } else if (key === "paste-options") {
                        onPasteViewOptions?.();
                      } else if (key === "push-options") {
                        onOpenPushModal?.();
                      } else if (key === "pull-options") {
                        onOpenPullModal?.();
                      }
                    },
                  }}
                >
                  <button
                    type="button"
                    aria-label="Custom view options"
                    className="realm-control-pill"
                    style={{ padding: "0 8px" }}
                  >
                    <IconGear size={14} />
                  </button>
                </Dropdown>
              </>
            )}
          </div>

          {/* RIGHT: [ Save view ▾ ] | [ 🔍 ] [ ▥ Columns ] [ Add Task ] */}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {isViewDirty && !autosaveView && onSaveView && (
              <>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    height: 28,
                    boxSizing: "border-box",
                    borderRadius: 6,
                    border: "1px solid rgba(255, 239, 117, 0.32)",
                    backgroundColor: "rgba(255, 239, 117, 0.08)",
                    overflow: "hidden",
                  }}
                >
                  <button
                    type="button"
                    onClick={onSaveView}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "var(--accent-yellow)",
                      fontSize: "var(--fs-pill)",
                      fontWeight: 500,
                      height: "100%",
                      lineHeight: "26px",
                      padding: "0 8px",
                      cursor: "pointer",
                    }}
                  >
                    Save view
                  </button>
                  <Dropdown
                    trigger={["click"]}
                    menu={{
                      items: [
                        {
                          key: "save",
                          label: (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 16,
                                width: "100%",
                              }}
                            >
                              <span>Save view</span>
                              <span
                                style={{
                                  fontSize: "var(--fs-meta)",
                                  color: "var(--text-4)",
                                }}
                              >
                                ⌘↵
                              </span>
                            </span>
                          ),
                        },
                        ...(onToggleAutosaveView
                          ? [
                              {
                                key: "autosave",
                                label: autosaveView
                                  ? "Disable Autosave"
                                  : "Enable Autosave",
                              },
                            ]
                          : []),
                        ...(onRevertView
                          ? [
                              { type: "divider" as const },
                              {
                                key: "revert",
                                label: "Revert changes",
                              },
                            ]
                          : []),
                      ],
                      onClick: ({ key }) => {
                        if (key === "save") {
                          onSaveView();
                        } else if (key === "autosave") {
                          onToggleAutosaveView?.();
                        } else if (key === "revert") {
                          onRevertView?.();
                        }
                      },
                    }}
                  >
                    <button
                      type="button"
                      aria-label="Save view options"
                      style={{
                        border: "none",
                        borderLeft: "1px solid rgba(255, 239, 117, 0.22)",
                        background: "transparent",
                        color: "var(--accent-yellow)",
                        height: "100%",
                        width: 24,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      <IconChevronDown size={11} />
                    </button>
                  </Dropdown>
                </div>
                <span
                  aria-hidden="true"
                  style={{
                    width: 1,
                    height: 16,
                    backgroundColor: "rgba(255, 255, 255, 0.12)",
                  }}
                />
              </>
            )}

            {/* 🔍 Search icon button (Coming soon placeholder) */}
            <Tooltip title="Search (Coming soon)">
              <button
                type="button"
                disabled
                aria-label="Search"
                className="realm-control-pill"
                style={{
                  padding: "0 8px",
                  cursor: "not-allowed",
                  opacity: 0.45,
                }}
              >
                <IconSearch size={14} />
              </button>
            </Tooltip>

            {/* ▥ Columns button */}
            <Dropdown
              trigger={["click"]}
              menu={{
                items: columnsMenuItems,
                onClick: ({ key }) => {
                  if (key.startsWith("preset:")) {
                    onSelectColumnPreset?.(key.slice("preset:".length));
                  } else if (key.startsWith("column:")) {
                    onToggleColumn?.(key.slice("column:".length));
                  } else if (key === "update-column-preset") {
                    if (activeColumnPresetId) {
                      onUpdateColumnPreset?.(activeColumnPresetId);
                    }
                  } else if (key === "reset-column-preset") {
                    if (activeColumnPresetId) {
                      onResetColumnPreset?.(activeColumnPresetId);
                    }
                  } else if (key === "create-preset") {
                    onCreateColumnPreset?.();
                  }
                },
              }}
            >
              <button
                type="button"
                aria-label="Columns"
                className="realm-control-pill"
              >
                <IconColumns size={14} />
                <span>Columns</span>
              </button>
            </Dropdown>

            <Button
              type="primary"
              size="small"
              style={{ height: 28 }}
              onClick={onClickNew}
            >
              {newLabel}
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}
