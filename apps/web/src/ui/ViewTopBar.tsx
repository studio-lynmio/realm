import type { MenuProps } from "antd";
import type { Field, RuleGroupType } from "react-querybuilder";
import {
  IconCalendar,
  IconGrid,
  IconKanban,
  IconPage,
  KIND_ICONS,
} from "./icons";
import { SplitButton } from "./SplitButton";
import {
  type ActionsColumnConfig,
  ColumnConfigPopover,
  type StatusColumnConfig,
} from "./topbar/ColumnConfigPopover";
import { TopBarSearchInput } from "./topbar/TopBarSearchInput";
import { ViewPresetBar } from "./topbar/ViewPresetBar";
import { ViewSaveControls } from "./topbar/ViewSaveControls";

export type { ActionsColumnConfig, StatusColumnConfig };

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
  { id: "name", label: "Task", pinned: true },
  { id: "owner", label: "Owner" },
  { id: "status", label: "Status" },
  { id: "priority", label: "Priority" },
  { id: "dates", label: "Dates" },
  { id: "estimate", label: "Estimate" },
  { id: "source", label: "Source" },
  { id: "actions", label: "More Actions" },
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
  visibility?: string;
  visibilityOptions?: ReadonlyArray<ViewTopBarOption>;
  onChangeVisibility?: (visibility: string) => void;
  showClosed?: boolean;
  onToggleShowClosed?: () => void;
  showArchived?: boolean;
  onToggleShowArchived?: () => void;
  dimUnavailable?: boolean;
  onToggleDimUnavailable?: () => void;
  dimFinalized?: boolean;
  onToggleDimFinalized?: () => void;
  suspendedGroupMode?: "combined" | "with_source";
  onToggleSuspendedGroupMode?: () => void;
  ownerDisplayMode?: "avatar_only" | "avatar_name";
  onToggleOwnerDisplayMode?: () => void;
  showDescriptions?: boolean;
  onToggleShowDescriptions?: () => void;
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
  globalColumnPresets?: TopBarColumnPreset[] | undefined;
  columnOptions?: readonly TopBarColumnOption[] | undefined;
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
  actionsColumnConfig?: ActionsColumnConfig;
  onChangeActionsColumnConfig?: (config: ActionsColumnConfig) => void;
  statusColumnConfig?: StatusColumnConfig;
  onChangeStatusColumnConfig?: (config: StatusColumnConfig) => void;
  newLabel?: string;
  onClickNew: () => void;
  newMenuItems?: MenuProps["items"];
  filterQuery?: RuleGroupType;
  onChangeFilterQuery?: (q: RuleGroupType) => void;
  filterFields?: readonly Field[];
  filterParticipants?: ReadonlyArray<{ id: string; name: string }>;
  filterContexts?: ReadonlyArray<{ id: string; name: string }>;
  globalFilter?: string;
  onGlobalFilterChange?: (filter: string) => void;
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
  dimFinalized = true,
  onToggleDimFinalized,
  suspendedGroupMode = "combined",
  onToggleSuspendedGroupMode,
  ownerDisplayMode = "avatar_only",
  onToggleOwnerDisplayMode,
  showDescriptions = true,
  onToggleShowDescriptions,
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
  visibleColumns = ["owner", "status", "priority", "dates", "actions"],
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
  actionsColumnConfig,
  onChangeActionsColumnConfig,
  statusColumnConfig,
  onChangeStatusColumnConfig,
  newLabel = "New",
  onClickNew,
  newMenuItems,
  filterQuery,
  onChangeFilterQuery,
  filterFields,
  filterParticipants,
  filterContexts,
  globalFilter,
  onGlobalFilterChange,
}: ViewTopBarProps) {
  const isCustomMode = activePresetId === "custom" || viewPresets.length === 0;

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

      {/* Tier 2: View Preset Bar & Global Outliner Controls */}
      {showTaskControls && (
        <div
          style={{
            minHeight: 40,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "4px 0",
            flexWrap: "wrap",
          }}
        >
          {/* Left: Presets, Filter, GroupBy, and Display Options */}
          <ViewPresetBar
            viewMode={viewMode}
            showTaskControls={showTaskControls}
            showOutlinerControls={showOutlinerControls}
            viewPresets={viewPresets}
            activePresetId={activePresetId}
            isPresetModified={isPresetModified}
            onSelectPreset={onSelectPreset}
            onResetToActivePreset={onResetToActivePreset}
            onSaveCurrentToContextCustom={onSaveCurrentToContextCustom}
            onSaveCurrentAsNewPreset={onSaveCurrentAsNewPreset}
            onDeleteCustomPreset={onDeleteCustomPreset}
            statusGroupOrder={statusGroupOrder}
            onToggleStatusGroupOrder={onToggleStatusGroupOrder}
            sortDir={sortDir}
            onToggleSortDir={onToggleSortDir}
            groupBy={groupBy}
            groupByOptions={groupByOptions}
            onChangeGroupBy={onChangeGroupBy}
            isCustomPinned={isCustomPinned}
            onTogglePinCustom={onTogglePinCustom}
            filterQuery={filterQuery}
            onChangeFilterQuery={onChangeFilterQuery}
            filterFields={filterFields ? [...filterFields] : undefined}
            filterParticipants={filterParticipants}
            filterContexts={filterContexts}
            visibility={visibility}
            visibilityOptions={visibilityOptions}
            onChangeVisibility={onChangeVisibility}
            showClosed={showClosed}
            onToggleShowClosed={onToggleShowClosed}
            showArchived={showArchived}
            onToggleShowArchived={onToggleShowArchived}
            showDescriptions={showDescriptions}
            onToggleShowDescriptions={onToggleShowDescriptions}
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
            autosaveView={autosaveView}
            onToggleAutosaveView={onToggleAutosaveView}
            onCopyViewOptions={onCopyViewOptions}
            onPasteViewOptions={onPasteViewOptions}
            hasClipboardViewOptions={hasClipboardViewOptions}
            onOpenPushModal={onOpenPushModal}
            canPushToChildren={canPushToChildren}
            onOpenPullModal={onOpenPullModal}
            canPullFromParent={canPullFromParent}
          />

          {/* Right: Dirty state, Search, Columns popover, Add button */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexShrink: 0,
            }}
          >
            <ViewSaveControls
              isViewDirty={isViewDirty}
              autosaveView={autosaveView}
              onSaveView={onSaveView}
              onToggleAutosaveView={onToggleAutosaveView}
              onRevertView={onRevertView}
            />

            <TopBarSearchInput
              globalFilter={globalFilter}
              onGlobalFilterChange={onGlobalFilterChange}
            />

            {/* ▥ Columns button - Progressive Disclosure */}
            {isCustomMode && (
              <ColumnConfigPopover
                globalColumnPresets={globalColumnPresets}
                columnOptions={columnOptions}
                activeColumnPresetId={activeColumnPresetId}
                onSelectColumnPreset={onSelectColumnPreset}
                visibleColumns={visibleColumns}
                onToggleColumn={onToggleColumn}
                onUpdateColumnPreset={onUpdateColumnPreset}
                onResetColumnPreset={onResetColumnPreset}
                onDeleteColumnPreset={onDeleteColumnPreset}
                onCreateColumnPreset={onCreateColumnPreset}
                actionsColumnConfig={actionsColumnConfig}
                onChangeActionsColumnConfig={onChangeActionsColumnConfig}
                statusColumnConfig={statusColumnConfig}
                onChangeStatusColumnConfig={onChangeStatusColumnConfig}
              />
            )}

            <SplitButton
              variant="primary"
              label={newLabel}
              onClick={onClickNew}
              menuAriaLabel={`${newLabel} options`}
              menu={
                newMenuItems && newMenuItems.length > 0
                  ? { items: newMenuItems }
                  : undefined
              }
            />
          </div>
        </div>
      )}
    </header>
  );
}
