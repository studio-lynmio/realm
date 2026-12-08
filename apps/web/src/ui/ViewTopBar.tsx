import { Button, Dropdown } from "antd";
import { useEffect } from "react";
import {
  IconCalendar,
  IconCheck,
  IconChevronDown,
  IconFilter,
  IconGrid,
  IconGroup,
  IconKanban,
  IconPage,
  IconSubtasks,
  KIND_ICONS,
} from "./icons";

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
  subtasksDisplayMode: SubtasksDisplayMode;
  onChangeSubtasksDisplayMode: (mode: SubtasksDisplayMode) => void;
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
  isViewDirty?: boolean;
  autosaveView?: boolean;
  onSaveView?: () => void;
  onToggleAutosaveView?: () => void;
  onRevertView?: () => void;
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
  dimUnavailable = true,
  onToggleDimUnavailable,
  showNotes = true,
  onToggleShowNotes,
  isViewDirty = false,
  autosaveView = false,
  onSaveView,
  onToggleAutosaveView,
  onRevertView,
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

            {showTaskControls ? (
              <Dropdown
                trigger={["click"]}
                menu={{
                  selectedKeys: [visibility],
                  items: [
                    ...visibilityOptions.map((opt) => ({
                      key: opt.value,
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
                          {opt.value === visibility && <IconCheck size={12} />}
                        </span>
                      ),
                    })),
                    { type: "divider" as const },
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
                      key: "toggle-dim-unavailable",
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
                    ...(onToggleShowNotes
                      ? [
                          {
                            key: "toggle-show-notes",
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
                        ]
                      : []),
                    ...(onToggleAutosaveView
                      ? [
                          { type: "divider" as const },
                          {
                            key: "toggle-autosave",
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
                        ]
                      : []),
                  ],
                  onClick: ({ key }) => {
                    if (key === "toggle-archived") {
                      onToggleShowArchived();
                    } else if (key === "toggle-dim-unavailable") {
                      onToggleDimUnavailable?.();
                    } else if (key === "toggle-show-notes") {
                      onToggleShowNotes?.();
                    } else if (key === "toggle-autosave") {
                      onToggleAutosaveView?.();
                    } else {
                      onChangeVisibility(key);
                    }
                  },
                }}
              >
                <button
                  type="button"
                  aria-label="Task visibility"
                  className={`realm-control-pill${visibility !== "remaining" || showArchived ? " realm-control-pill--active" : ""}`}
                >
                  <IconFilter size={14} />
                  <span>
                    {showArchived
                      ? `${currentVisibilityLabel} · Archived`
                      : currentVisibilityLabel}
                  </span>
                </button>
              </Dropdown>
            ) : (
              <Dropdown
                trigger={["click"]}
                menu={{
                  items: [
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
                    ...(onToggleAutosaveView
                      ? [
                          { type: "divider" as const },
                          {
                            key: "toggle-autosave",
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
                        ]
                      : []),
                  ],
                  onClick: ({ key }) => {
                    if (key === "toggle-closed") {
                      onToggleShowClosed();
                    } else if (key === "toggle-archived") {
                      onToggleShowArchived();
                    } else if (key === "toggle-autosave") {
                      onToggleAutosaveView?.();
                    }
                  },
                }}
              >
                <button
                  type="button"
                  aria-label="Filter"
                  className={`realm-control-pill${showClosed || showArchived ? " realm-control-pill--active" : ""}`}
                >
                  <IconFilter size={14} />
                  <span>
                    {[
                      showClosed ? "Closed" : null,
                      showArchived ? "Archived" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Filter"}
                  </span>
                </button>
              </Dropdown>
            )}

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
