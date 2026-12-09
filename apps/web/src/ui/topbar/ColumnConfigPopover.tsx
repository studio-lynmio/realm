import { Checkbox, Divider, Popover, Radio, Select } from "antd";
import { useMemo } from "react";
import { IconCheck, IconColumns } from "../icons";
import type { TopBarColumnOption, TopBarColumnPreset } from "../ViewTopBar";

export interface ActionsColumnConfig {
  includeHumanTaskOps: boolean;
  includeOwnerOps: boolean;
  includeSourceOps: boolean;
  hideWhenColumnVisible: boolean;
  ownerOpsScope: "auto" | "always" | "never";
  displayStyle: "split" | "menu";
}

export interface StatusColumnConfig {
  ownerOpsScope: "auto" | "always" | "never";
}

export const DEFAULT_ACTIONS_COLUMN_CONFIG: ActionsColumnConfig = {
  includeHumanTaskOps: true,
  includeOwnerOps: true,
  includeSourceOps: true,
  hideWhenColumnVisible: true,
  ownerOpsScope: "auto",
  displayStyle: "split",
};

export const DEFAULT_STATUS_COLUMN_CONFIG: StatusColumnConfig = {
  ownerOpsScope: "auto",
};

export interface ColumnConfigPopoverProps {
  globalColumnPresets?: TopBarColumnPreset[] | undefined;
  columnOptions?: readonly TopBarColumnOption[] | undefined;
  activeColumnPresetId?: string | undefined;
  onSelectColumnPreset?: ((id: string) => void) | undefined;
  visibleColumns?: string[] | undefined;
  onToggleColumn?: ((columnId: string) => void) | undefined;
  onUpdateColumnPreset?: ((id: string) => void) | undefined;
  onResetColumnPreset?: ((id: string) => void) | undefined;
  onDeleteColumnPreset?: ((id: string) => void) | undefined;
  onCreateColumnPreset?: (() => void) | undefined;
  actionsColumnConfig?: ActionsColumnConfig | undefined;
  onChangeActionsColumnConfig?:
    | ((config: ActionsColumnConfig) => void)
    | undefined;
  statusColumnConfig?: StatusColumnConfig | undefined;
  onChangeStatusColumnConfig?:
    | ((config: StatusColumnConfig) => void)
    | undefined;
}

function areSetsEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((item) => setB.has(item));
}

export function ColumnConfigPopover({
  globalColumnPresets = [],
  columnOptions = [],
  activeColumnPresetId,
  onSelectColumnPreset,
  visibleColumns = [],
  onToggleColumn,
  onUpdateColumnPreset,
  onResetColumnPreset,
  onDeleteColumnPreset,
  onCreateColumnPreset,
  actionsColumnConfig = DEFAULT_ACTIONS_COLUMN_CONFIG,
  onChangeActionsColumnConfig,
  statusColumnConfig = DEFAULT_STATUS_COLUMN_CONFIG,
  onChangeStatusColumnConfig,
}: ColumnConfigPopoverProps) {
  const activeColumnPresetItem = useMemo(
    () => globalColumnPresets.find((p) => p.id === activeColumnPresetId),
    [globalColumnPresets, activeColumnPresetId],
  );

  const isColumnPresetModified = useMemo(() => {
    if (!activeColumnPresetItem) return false;
    return !areSetsEqual(visibleColumns, activeColumnPresetItem.visibleColumns);
  }, [visibleColumns, activeColumnPresetItem]);

  const popoverContent = (
    <div
      style={{
        width: 280,
        maxHeight: 520,
        overflowY: "auto",
        padding: "4px 0",
        color: "var(--text-1, #e0e0e0)",
        fontSize: 12,
      }}
    >
      {/* Presets Header */}
      <div
        style={{
          padding: "4px 12px 6px",
          fontWeight: 600,
          color: "var(--text-3, #888)",
          textTransform: "uppercase",
          fontSize: 11,
          letterSpacing: 0.5,
        }}
      >
        Column Presets
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 2,
          padding: "0 4px",
        }}
      >
        {globalColumnPresets.map((preset) => {
          const isMatch = areSetsEqual(visibleColumns, preset.visibleColumns);
          const isCurrentActive = preset.id === activeColumnPresetId;
          return (
            <div
              key={preset.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "2px 8px",
                borderRadius: 4,
                background: isCurrentActive
                  ? "rgba(255, 255, 255, 0.08)"
                  : "transparent",
              }}
            >
              <button
                type="button"
                onClick={() => onSelectColumnPreset?.(preset.id)}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "inherit",
                  fontSize: 12,
                  fontWeight: isCurrentActive ? 500 : 400,
                  cursor: "pointer",
                  padding: "4px 0",
                  textAlign: "left",
                  flexGrow: 1,
                }}
              >
                {preset.name}
              </button>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {isMatch && <IconCheck size={12} />}
                {onDeleteColumnPreset &&
                  !preset.isDefault &&
                  preset.id !== "default" && (
                    <button
                      type="button"
                      aria-label={`Delete preset ${preset.name}`}
                      onClick={() => onDeleteColumnPreset(preset.id)}
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "var(--text-4, #666)",
                        cursor: "pointer",
                        fontSize: 14,
                        padding: "0 2px",
                        lineHeight: 1,
                      }}
                    >
                      ×
                    </button>
                  )}
              </span>
            </div>
          );
        })}

        {isColumnPresetModified && activeColumnPresetItem && (
          <div style={{ display: "flex", gap: 8, padding: "4px 8px" }}>
            {onUpdateColumnPreset && (
              <button
                type="button"
                onClick={() => onUpdateColumnPreset(activeColumnPresetItem.id)}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "var(--accent-yellow, #e5a00d)",
                  cursor: "pointer",
                  fontSize: 11,
                  padding: 0,
                  textAlign: "left",
                }}
              >
                Update "{activeColumnPresetItem.name}"
              </button>
            )}
            {onResetColumnPreset && (
              <button
                type="button"
                onClick={() => onResetColumnPreset(activeColumnPresetItem.id)}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "var(--text-3, #888)",
                  cursor: "pointer",
                  fontSize: 11,
                  padding: 0,
                  textAlign: "left",
                }}
              >
                Reset
              </button>
            )}
          </div>
        )}

        {onCreateColumnPreset && (
          <button
            type="button"
            onClick={() => onCreateColumnPreset()}
            style={{
              border: "none",
              background: "transparent",
              color: "var(--accent-blue, #1677ff)",
              cursor: "pointer",
              fontSize: 11,
              padding: "4px 8px",
              textAlign: "left",
            }}
          >
            + New column preset…
          </button>
        )}
      </div>

      <Divider style={{ margin: "8px 0" }} />

      {/* Columns Header */}
      <div
        style={{
          padding: "4px 12px 6px",
          fontWeight: 600,
          color: "var(--text-3, #888)",
          textTransform: "uppercase",
          fontSize: 11,
          letterSpacing: 0.5,
        }}
      >
        Visible Columns
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 2,
          padding: "0 4px",
        }}
      >
        {columnOptions.map((col) => {
          const isPinned = col.pinned;
          const isVisible = isPinned || visibleColumns.includes(col.id);

          return (
            <div
              key={col.id}
              style={{ display: "flex", flexDirection: "column" }}
            >
              {isPinned ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "5px 8px",
                    borderRadius: 4,
                    opacity: 0.6,
                    userSelect: "none",
                  }}
                >
                  <span>{col.label} (Pinned)</span>
                  <IconCheck size={12} />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onToggleColumn?.(col.id)}
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "inherit",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "5px 8px",
                    borderRadius: 4,
                    cursor: "pointer",
                    textAlign: "left",
                    width: "100%",
                  }}
                >
                  <span>{col.label}</span>
                  {isVisible && <IconCheck size={12} />}
                </button>
              )}

              {/* Sub-options for actions column */}
              {col.id === "actions" && isVisible && (
                <div
                  style={{
                    margin: "2px 8px 8px 16px",
                    padding: "8px",
                    background: "rgba(255, 255, 255, 0.03)",
                    border: "1px solid rgba(255, 255, 255, 0.06)",
                    borderRadius: 4,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--text-2, #aaa)",
                    }}
                  >
                    Actions Column Settings
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span style={{ fontSize: 11 }}>Human Task Operations</span>
                    <Checkbox
                      checked={actionsColumnConfig.includeHumanTaskOps}
                      onChange={(e) =>
                        onChangeActionsColumnConfig?.({
                          ...actionsColumnConfig,
                          includeHumanTaskOps: e.target.checked,
                        })
                      }
                    />
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span style={{ fontSize: 11 }}>Owner / Assignment</span>
                    <Checkbox
                      checked={actionsColumnConfig.includeOwnerOps}
                      onChange={(e) =>
                        onChangeActionsColumnConfig?.({
                          ...actionsColumnConfig,
                          includeOwnerOps: e.target.checked,
                        })
                      }
                    />
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span style={{ fontSize: 11 }}>Source / References</span>
                    <Checkbox
                      checked={actionsColumnConfig.includeSourceOps}
                      onChange={(e) =>
                        onChangeActionsColumnConfig?.({
                          ...actionsColumnConfig,
                          includeSourceOps: e.target.checked,
                        })
                      }
                    />
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span style={{ fontSize: 11 }}>
                      Auto-deduplicate Visible
                    </span>
                    <Checkbox
                      checked={actionsColumnConfig.hideWhenColumnVisible}
                      onChange={(e) =>
                        onChangeActionsColumnConfig?.({
                          ...actionsColumnConfig,
                          hideWhenColumnVisible: e.target.checked,
                        })
                      }
                    />
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 3,
                    }}
                  >
                    <div style={{ fontSize: 11, color: "var(--text-3, #888)" }}>
                      Ownership Actions:
                    </div>
                    <Select
                      size="small"
                      value={actionsColumnConfig.ownerOpsScope}
                      onChange={(val) =>
                        onChangeActionsColumnConfig?.({
                          ...actionsColumnConfig,
                          ownerOpsScope: val,
                        })
                      }
                      options={[
                        { label: "Auto (when Owner hidden)", value: "auto" },
                        { label: "Always show", value: "always" },
                        { label: "Never show", value: "never" },
                      ]}
                      style={{ width: "100%" }}
                    />
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 3,
                    }}
                  >
                    <div style={{ fontSize: 11, color: "var(--text-3, #888)" }}>
                      Display Style:
                    </div>
                    <Radio.Group
                      size="small"
                      value={actionsColumnConfig.displayStyle}
                      onChange={(e) =>
                        onChangeActionsColumnConfig?.({
                          ...actionsColumnConfig,
                          displayStyle: e.target.value,
                        })
                      }
                      optionType="button"
                      buttonStyle="solid"
                      options={[
                        { label: "Split", value: "split" },
                        { label: "Menu", value: "menu" },
                      ]}
                    />
                  </div>
                </div>
              )}

              {/* Sub-options for status column */}
              {col.id === "status" && isVisible && (
                <div
                  style={{
                    margin: "2px 8px 8px 16px",
                    padding: "8px",
                    background: "rgba(255, 255, 255, 0.03)",
                    border: "1px solid rgba(255, 255, 255, 0.06)",
                    borderRadius: 4,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--text-2, #aaa)",
                    }}
                  >
                    Status Column Settings
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 3,
                    }}
                  >
                    <div style={{ fontSize: 11, color: "var(--text-3, #888)" }}>
                      Ownership Actions:
                    </div>
                    <Select
                      size="small"
                      value={statusColumnConfig.ownerOpsScope}
                      onChange={(val) =>
                        onChangeStatusColumnConfig?.({
                          ...statusColumnConfig,
                          ownerOpsScope: val,
                        })
                      }
                      options={[
                        { label: "Auto (when Owner hidden)", value: "auto" },
                        { label: "Always show", value: "always" },
                        { label: "Never show", value: "never" },
                      ]}
                      style={{ width: "100%" }}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <Popover
      trigger={["click"]}
      placement="bottomRight"
      content={popoverContent}
      overlayClassName="realm-column-config-popover"
    >
      <button type="button" aria-label="Columns" className="realm-control-pill">
        <IconColumns size={14} />
        <span>Columns</span>
      </button>
    </Popover>
  );
}
