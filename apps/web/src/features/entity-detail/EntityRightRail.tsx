import {
  ArrowsLeftRight,
  CaretDoubleLeft,
  CaretDoubleRight,
  Pulse,
} from "@phosphor-icons/react";
import { Tag, Tooltip, Typography } from "antd";
import type {
  ProvActivity,
  RealmEntity,
  Relationship,
  Task,
} from "../../domain/types";
import { REALM_PALETTE, STATUS_LABELS } from "../../ui/theme";

export type RightPanelTab = "activity" | "relationships";

function formatProvActivity(act: ProvActivity): string {
  const actor = act.actorSub || "system";
  const payload = act.payload;
  const fromStatus =
    typeof payload.from_status === "string"
      ? payload.from_status
      : typeof payload.fromStatus === "string"
        ? payload.fromStatus
        : null;
  const toStatus =
    typeof payload.to_status === "string"
      ? payload.to_status
      : typeof payload.toStatus === "string"
        ? payload.toStatus
        : null;

  switch (act.activityType) {
    case "create":
      return `${actor} created this item`;
    case "status_transition":
      if (fromStatus && toStatus) {
        const fromLabel = STATUS_LABELS[fromStatus] ?? fromStatus;
        const toLabel = STATUS_LABELS[toStatus] ?? toStatus;
        return `${actor} changed status from ${fromLabel} to ${toLabel}`;
      }
      if (toStatus) {
        const toLabel = STATUS_LABELS[toStatus] ?? toStatus;
        return `${actor} changed status to ${toLabel}`;
      }
      return `${actor} updated status`;
    case "archive":
      if (payload.action === "soft_delete") {
        return `${actor} deleted this item`;
      }
      return payload.archived === false
        ? `${actor} unarchived this item`
        : `${actor} archived this item`;
    case "update":
      if (payload.archived === true) {
        return `${actor} archived this item`;
      }
      if (payload.archived === false) {
        return `${actor} unarchived this item`;
      }
      if (
        payload.action === "move_task" ||
        "parent_task_id" in payload ||
        "sort_order" in payload
      ) {
        return `${actor} moved this task`;
      }
      return `${actor} updated details`;
    default:
      return `${actor} performed ${act.activityType}`;
  }
}

export interface EntityFloatingRailProps {
  rightCollapsed: boolean;
  rightTab: RightPanelTab;
  onToggleRightCollapsed: () => void;
  onSelectRightTab: (tab: RightPanelTab) => void;
}

export function EntityFloatingRail({
  rightCollapsed,
  rightTab,
  onToggleRightCollapsed,
  onSelectRightTab,
}: EntityFloatingRailProps) {
  return (
    <div
      style={{
        position: "sticky",
        top: 0,
        alignSelf: "flex-start",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: 4,
        gap: 4,
        borderRadius: 6,
        backgroundColor: "rgba(255, 255, 255, 0.04)",
        border: "1px solid rgba(255, 255, 255, 0.08)",
        flexShrink: 0,
      }}
    >
      <Tooltip title={rightCollapsed ? "Expand panel" : "Collapse panel"}>
        <button
          type="button"
          aria-label={rightCollapsed ? "Expand panel" : "Collapse panel"}
          className="realm-icon-btn"
          onClick={onToggleRightCollapsed}
        >
          {rightCollapsed ? (
            <CaretDoubleLeft size={15} weight="bold" />
          ) : (
            <CaretDoubleRight size={15} weight="bold" />
          )}
        </button>
      </Tooltip>

      <div
        aria-hidden="true"
        style={{
          width: 18,
          height: 1,
          backgroundColor: "rgba(255, 255, 255, 0.08)",
          margin: "2px 0",
        }}
      />

      <Tooltip title="Activity">
        <button
          type="button"
          aria-label="Show Activity"
          className="realm-icon-btn"
          onClick={() => {
            onSelectRightTab("activity");
            if (rightCollapsed) {
              onToggleRightCollapsed();
            }
          }}
          style={
            !rightCollapsed && rightTab === "activity"
              ? {
                  color: REALM_PALETTE.accent,
                  backgroundColor: REALM_PALETTE.accentSubtle,
                }
              : undefined
          }
        >
          <Pulse size={15} weight="bold" />
        </button>
      </Tooltip>

      <Tooltip title="Relationships">
        <button
          type="button"
          aria-label="Show Relationships"
          className="realm-icon-btn"
          onClick={() => {
            onSelectRightTab("relationships");
            if (rightCollapsed) {
              onToggleRightCollapsed();
            }
          }}
          style={
            !rightCollapsed && rightTab === "relationships"
              ? {
                  color: REALM_PALETTE.accent,
                  backgroundColor: REALM_PALETTE.accentSubtle,
                }
              : undefined
          }
        >
          <ArrowsLeftRight size={15} weight="bold" />
        </button>
      </Tooltip>
    </div>
  );
}

export interface EntityRightPanelContentProps {
  entity: RealmEntity;
  rightTab: RightPanelTab;
  provActivities: readonly ProvActivity[];
  entityRelationships: readonly Relationship[];
  taskById: ReadonlyMap<string, Task>;
  onSelectEntityId?: (id: string) => void;
}

export function EntityRightPanelContent({
  entity,
  rightTab,
  provActivities,
  entityRelationships,
  taskById,
  onSelectEntityId,
}: EntityRightPanelContentProps) {
  if (rightTab === "activity") {
    return (
      <div data-testid="entity-activity-rail">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 14,
          }}
        >
          <Typography.Text
            strong
            style={{
              fontSize: "var(--fs-section)",
              fontWeight: 600,
              color: "var(--text-1)",
            }}
          >
            Activity
          </Typography.Text>
          <Typography.Text
            style={{
              fontSize: "var(--fs-meta)",
              color: REALM_PALETTE.textTertiary,
            }}
          >
            Created {entity.createdAt.slice(0, 10)}
          </Typography.Text>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {provActivities.length === 0 ? (
            <Typography.Text
              type="secondary"
              style={{ fontSize: "var(--fs-pill)" }}
            >
              No activity yet
            </Typography.Text>
          ) : (
            provActivities.slice(0, 20).map((act) => (
              <div
                key={act.id}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8,
                  fontSize: "var(--fs-pill)",
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    backgroundColor: REALM_PALETTE.accent,
                    marginTop: 6,
                    flexShrink: 0,
                  }}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      color: REALM_PALETTE.textBody,
                      lineHeight: 1.45,
                      wordBreak: "break-word",
                    }}
                  >
                    {formatProvActivity(act)}
                  </div>
                  <div
                    style={{
                      fontSize: "var(--fs-meta)",
                      color: REALM_PALETTE.textMuted,
                      marginTop: 2,
                    }}
                  >
                    {act.startedAt.slice(0, 19).replace("T", " ")}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div data-testid="entity-relationships-rail">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 14,
        }}
      >
        <Typography.Text
          strong
          style={{
            fontSize: "var(--fs-section)",
            fontWeight: 600,
            color: "var(--text-1)",
          }}
        >
          Relationships
        </Typography.Text>
        <Typography.Text
          style={{
            fontSize: "var(--fs-meta)",
            color: REALM_PALETTE.textTertiary,
          }}
        >
          {entityRelationships.length}
        </Typography.Text>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {entityRelationships.length === 0 ? (
          <Typography.Text
            type="secondary"
            style={{ fontSize: "var(--fs-pill)" }}
          >
            No relationships yet
          </Typography.Text>
        ) : (
          entityRelationships.map((rel) => {
            const isSource = rel.sourceId === entity.id;
            const otherId = isSource ? rel.targetId : rel.sourceId;
            const otherTask = taskById.get(otherId);
            const label = otherTask ? otherTask.name : otherId.slice(0, 8);
            return (
              <button
                key={rel.id}
                type="button"
                onClick={() => onSelectEntityId?.(otherId)}
                className="realm-cell-trigger"
                style={{
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "6px 8px",
                  border: `1px solid ${REALM_PALETTE.border}`,
                  textAlign: "left",
                }}
              >
                <span
                  style={{
                    color: REALM_PALETTE.textBody,
                    fontSize: "var(--fs-pill)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {isSource ? "→ " : "← "}
                  {label}
                </span>
                <Tag
                  style={{
                    margin: 0,
                    fontSize: "var(--fs-meta)",
                    borderRadius: 4,
                    fontFamily: "var(--font-mono)",
                    flexShrink: 0,
                  }}
                >
                  {rel.relationshipType}
                </Tag>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
