import { PushPin } from "@phosphor-icons/react";
import { Dropdown, type MenuProps, Tooltip } from "antd";
import { useMemo } from "react";
import type { Field, RuleGroupType } from "react-querybuilder";
import { TaskFilterPopover } from "../filter/TaskFilterPopover";
import {
  IconCheck,
  IconChevronDown,
  IconFilter,
  IconGear,
  IconGroup,
  IconPin,
} from "../icons";
import type {
  TopBarViewMode,
  TopBarViewPresetItem,
  ViewTopBarOption,
} from "../ViewTopBar";
import { DisplayOptionsPopover } from "./DisplayOptionsPopover";

export interface ViewPresetBarProps {
  viewMode: TopBarViewMode;
  showTaskControls: boolean;
  showOutlinerControls: boolean;
  viewPresets: readonly TopBarViewPresetItem[];
  activePresetId?: string | undefined;
  isPresetModified?: boolean | undefined;
  onSelectPreset?: ((id: string) => void) | undefined;
  onResetToActivePreset?: (() => void) | undefined;
  onSaveCurrentToContextCustom?: (() => void) | undefined;
  onSaveCurrentAsNewPreset?: (() => void) | undefined;
  onDeleteCustomPreset?: ((id: string) => void) | undefined;
  statusGroupOrder?: ("desc" | "asc") | undefined;
  onToggleStatusGroupOrder?: (() => void) | undefined;
  sortDir?: ("asc" | "desc") | undefined;
  onToggleSortDir?: (() => void) | undefined;
  groupBy: string;
  groupByOptions: ReadonlyArray<ViewTopBarOption>;
  onChangeGroupBy: (groupBy: string) => void;
  isCustomPinned?: boolean | undefined;
  onTogglePinCustom?: (() => void) | undefined;
  // Filter engine & legacy
  filterQuery?: RuleGroupType | undefined;
  onChangeFilterQuery?: ((query: RuleGroupType) => void) | undefined;
  filterFields?: Field[] | undefined;
  filterParticipants?: ReadonlyArray<{ id: string; name: string }> | undefined;
  filterContexts?: ReadonlyArray<{ id: string; name: string }> | undefined;
  visibility?: string | undefined;
  visibilityOptions?: ReadonlyArray<ViewTopBarOption> | undefined;
  onChangeVisibility?: ((visibility: string) => void) | undefined;
  showClosed?: boolean | undefined;
  onToggleShowClosed?: (() => void) | undefined;
  showArchived?: boolean | undefined;
  onToggleShowArchived?: (() => void) | undefined;
  // Display options
  showNotes?: boolean | undefined;
  onToggleShowNotes?: (() => void) | undefined;
  showContextBadge?: boolean | undefined;
  onToggleShowContextBadge?: (() => void) | undefined;
  showDependencyBadges?: boolean | undefined;
  onToggleShowDependencyBadges?: (() => void) | undefined;
  showSubtaskBadge?: boolean | undefined;
  onToggleShowSubtaskBadge?: (() => void) | undefined;
  dimUnavailable?: boolean | undefined;
  onToggleDimUnavailable?: (() => void) | undefined;
  dimFinalized?: boolean | undefined;
  onToggleDimFinalized?: (() => void) | undefined;
  suspendedGroupMode?: ("combined" | "with_source") | undefined;
  onToggleSuspendedGroupMode?: (() => void) | undefined;
  ownerDisplayMode?: ("avatar_only" | "avatar_name") | undefined;
  onToggleOwnerDisplayMode?: (() => void) | undefined;
  monochromeBullets?: boolean | undefined;
  onToggleMonochromeBullets?: (() => void) | undefined;
  // Custom Settings (Gear)
  autosaveView?: boolean | undefined;
  onToggleAutosaveView?: (() => void) | undefined;
  onCopyViewOptions?: (() => void) | undefined;
  onPasteViewOptions?: (() => void) | undefined;
  hasClipboardViewOptions?: boolean | undefined;
  onOpenPushModal?: (() => void) | undefined;
  canPushToChildren?: boolean | undefined;
  onOpenPullModal?: (() => void) | undefined;
  canPullFromParent?: boolean | undefined;
}

export function ViewPresetBar(props: ViewPresetBarProps) {
  const {
    viewPresets,
    activePresetId = "custom",
    isPresetModified,
    onSelectPreset,
    onResetToActivePreset,
    onSaveCurrentToContextCustom,
    onSaveCurrentAsNewPreset,
    onDeleteCustomPreset,
    showOutlinerControls,
    statusGroupOrder,
    onToggleStatusGroupOrder,
    sortDir,
    onToggleSortDir,
    groupBy,
    groupByOptions,
    onChangeGroupBy,
    isCustomPinned,
    onTogglePinCustom,
    filterQuery,
    onChangeFilterQuery,
    filterFields,
    filterParticipants,
    filterContexts,
    showTaskControls,
    visibility,
    visibilityOptions,
    onChangeVisibility,
    showClosed,
    onToggleShowClosed,
    showArchived,
    onToggleShowArchived,
    showNotes,
    onToggleShowNotes,
    showContextBadge,
    onToggleShowContextBadge,
    showDependencyBadges,
    onToggleShowDependencyBadges,
    showSubtaskBadge,
    onToggleShowSubtaskBadge,
    dimUnavailable,
    onToggleDimUnavailable,
    dimFinalized,
    onToggleDimFinalized,
    suspendedGroupMode,
    onToggleSuspendedGroupMode,
    ownerDisplayMode,
    onToggleOwnerDisplayMode,
    monochromeBullets,
    onToggleMonochromeBullets,
    autosaveView,
    onToggleAutosaveView,
    onCopyViewOptions,
    onPasteViewOptions,
    hasClipboardViewOptions,
    onOpenPushModal,
    canPushToChildren,
    onOpenPullModal,
    canPullFromParent,
  } = props;

  const currentGroupLabel =
    groupBy === "stage"
      ? "State Group"
      : (groupByOptions.find((o) => o.value === groupBy)?.label ?? groupBy);
  const currentVisibilityLabel =
    visibilityOptions?.find((o) => o.value === visibility)?.label ??
    visibility ??
    "Remaining";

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

  const isCustomMode = activePresetId === "custom" || viewPresets.length === 0;

  return (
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
                {isCustomPinned ? (
                  <PushPin size={14} weight="fill" color="var(--accent)" />
                ) : (
                  <IconPin size={14} />
                )}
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
                  label: opt.value === "stage" ? "State Group" : opt.label,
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
          {filterQuery && onChangeFilterQuery ? (
            <TaskFilterPopover
              query={filterQuery}
              onQueryChange={onChangeFilterQuery}
              fields={filterFields}
              participants={filterParticipants}
              contexts={filterContexts}
              isModified={isPresetModified}
              onResetToPreset={onResetToActivePreset}
            />
          ) : (
            <Dropdown
              trigger={["click"]}
              menu={{
                items: [
                  ...(showTaskControls && visibilityOptions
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
                    onChangeVisibility?.(key.slice("vis:".length));
                  } else if (key === "toggle-archived") {
                    onToggleShowArchived?.();
                  } else if (key === "toggle-closed") {
                    onToggleShowClosed?.();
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
          )}

          {/* Display Options Popover */}
          <DisplayOptionsPopover
            showNotes={showNotes}
            onToggleShowNotes={onToggleShowNotes}
            showContextBadge={showContextBadge}
            onToggleShowContextBadge={onToggleShowContextBadge}
            showDependencyBadges={showDependencyBadges}
            onToggleShowDependencyBadges={onToggleShowDependencyBadges}
            showSubtaskBadge={showSubtaskBadge}
            onToggleShowSubtaskBadge={onToggleShowSubtaskBadge}
            dimUnavailable={dimUnavailable}
            onToggleDimUnavailable={onToggleDimUnavailable}
            dimFinalized={dimFinalized}
            onToggleDimFinalized={onToggleDimFinalized}
            suspendedGroupMode={suspendedGroupMode}
            onToggleSuspendedGroupMode={onToggleSuspendedGroupMode}
            ownerDisplayMode={ownerDisplayMode}
            onToggleOwnerDisplayMode={onToggleOwnerDisplayMode}
            monochromeBullets={monochromeBullets}
            onToggleMonochromeBullets={onToggleMonochromeBullets}
          />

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
  );
}
