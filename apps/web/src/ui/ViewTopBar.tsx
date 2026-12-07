import { Button, Dropdown } from "antd";
import {
  IconArchive,
  IconCalendar,
  IconFilter,
  IconGrid,
  IconGroup,
  IconKanban,
  IconSubtasks,
  KIND_ICONS,
} from "./icons";

export type TopBarViewMode = "outliner" | "grid" | "kanban" | "calendar";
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
  subtasksDisplayMode: SubtasksDisplayMode;
  onChangeSubtasksDisplayMode: (mode: SubtasksDisplayMode) => void;
  visibility: string;
  visibilityOptions: ReadonlyArray<ViewTopBarOption>;
  onChangeVisibility: (visibility: string) => void;
  showClosed: boolean;
  onToggleShowClosed: () => void;
  showArchived: boolean;
  onToggleShowArchived: () => void;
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
  subtasksDisplayMode,
  onChangeSubtasksDisplayMode,
  visibility,
  visibilityOptions,
  onChangeVisibility,
  showClosed,
  onToggleShowClosed,
  showArchived,
  onToggleShowArchived,
  onClickNew,
}: ViewTopBarProps) {
  const currentGroupLabel =
    groupByOptions.find((o) => o.value === groupBy)?.label ?? groupBy;
  const currentVisibilityLabel =
    visibilityOptions.find((o) => o.value === visibility)?.label ?? visibility;

  return (
    <header style={{ marginBottom: 12 }}>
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
      <div
        style={{
          height: 40,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {showOutlinerControls && (
            <>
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

              <Dropdown
                trigger={["click"]}
                menu={{
                  selectedKeys: [subtasksDisplayMode],
                  items: [
                    { key: "expanded", label: "Expanded" },
                    { key: "collapsed", label: "Collapsed" },
                  ],
                  onClick: ({ key }) =>
                    onChangeSubtasksDisplayMode(key as SubtasksDisplayMode),
                }}
              >
                <button
                  type="button"
                  aria-label="Subtasks display"
                  className={`realm-control-pill${subtasksDisplayMode === "collapsed" ? " realm-control-pill--active" : ""}`}
                >
                  <IconSubtasks size={14} />
                  <span>
                    {subtasksDisplayMode === "collapsed"
                      ? "Subtasks: Collapsed"
                      : "Subtasks"}
                  </span>
                </button>
              </Dropdown>
            </>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {showTaskControls ? (
            <Dropdown
              trigger={["click"]}
              menu={{
                selectedKeys: [visibility],
                items: visibilityOptions.map((opt) => ({
                  key: opt.value,
                  label: opt.label,
                })),
                onClick: ({ key }) => onChangeVisibility(key),
              }}
            >
              <button
                type="button"
                aria-label="Task visibility"
                className={`realm-control-pill${visibility !== "remaining" ? " realm-control-pill--active" : ""}`}
              >
                <IconFilter size={14} />
                <span>{currentVisibilityLabel}</span>
              </button>
            </Dropdown>
          ) : (
            <button
              type="button"
              aria-label="Show Closed"
              aria-pressed={showClosed}
              className={`realm-control-pill${showClosed ? " realm-control-pill--active" : ""}`}
              onClick={onToggleShowClosed}
            >
              <IconFilter size={14} />
              <span>Closed</span>
            </button>
          )}

          <button
            type="button"
            aria-label="Show Archived"
            aria-pressed={showArchived}
            className={`realm-control-pill${showArchived ? " realm-control-pill--active" : ""}`}
            onClick={onToggleShowArchived}
          >
            <IconArchive size={14} />
            <span>Archived</span>
          </button>

          <Button
            type="primary"
            size="small"
            style={{ height: 28 }}
            onClick={onClickNew}
          >
            New
          </Button>
        </div>
      </div>
    </header>
  );
}
